// /api/admin/tournaments/[id]/draw/plan  (format planner)
//   POST { action: "suggest", priorTournamentId? }            workable layouts for the entered teams, the seeding order and the new teams
//   POST { action: "preview", optionId, priorTournamentId? }  the seeded placement for one layout (the screen lets admins move teams)
//   POST { action: "apply", placement, priorTournamentId? }   write the pools/divisions and seeds into the draw (finals stay manual)
//   POST { action: "placings", placings: { [entryId]: place } }  record this tournament's final placings, used to seed next year
// Seeding comes from the prior tournament's recorded placings (matched by canonical team); new teams go last.
import { placingPosition, placingsFromResults, type PlacingResult } from "@/lib/competitions/placings";
import { areaGuard } from "@/lib/access/enforce";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { requirePermission } from "@/lib/auth/middleware";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { requireRepTournamentResourceAccess, type RepTournamentHostDoc } from "@/lib/auth/repTournamentScope";
import { TournamentDrawStateSchema } from "@/lib/db/schemas/repTournamentDraw.schema";
import { mergeDrawState } from "@/lib/tournaments/tournamentDraw";
import { divisionsForDraw, placeTeams, seedOrder, suggestFormats, validatePlacement, type PlanEntry, type Placement } from "@/lib/tournaments/formatPlanner";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const filter = (id: string) => (ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { tournamentId: id });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const areaDenied = await areaGuard("competitions", "POST");
  if (areaDenied) return areaDenied;

  const { user, response } = await requirePermission(request, "selection.manage");
  if (response) return response;
  const { id } = await params;
  const b = (await request.json().catch(() => ({}))) as Doc;
  const db = (await clientPromise).db(dbName());
  const tournament = (await db.collection("rep_tournaments").findOne(filter(id))) as Doc | null;
  if (!tournament) return NextResponse.json({ error: "Tournament not found" }, { status: 404 });
  const scope = await requireRepTournamentResourceAccess(request, tournament as RepTournamentHostDoc);
  if (scope.response) return scope.response;
  const tournamentId = String(tournament.tournamentId ?? id);
  const now = new Date().toISOString();

  const rows = (await db.collection("team_tournament_entries").find({ tournamentId, status: { $nin: ["withdrawn"] } }).toArray()) as Doc[];
  const entries: PlanEntry[] = rows.map((r) => ({ entryId: String(r.entryId), canonicalId: String(r.canonicalTeamId || r.teamId), name: String(r.teamName ?? r.entryId) }));
  const nameOf = Object.fromEntries(entries.map((e) => [e.entryId, e.name]));

  if (b.action === "placings") {
    const placings = (b.placings ?? {}) as Record<string, unknown>;
    const byCanonical: Record<string, number> = {};
    for (const e of entries) { const n = Number(placings[e.entryId]); if (Number.isInteger(n) && n >= 1 && n <= 999) byCanonical[e.canonicalId] = n; }
    await db.collection("rep_tournaments").updateOne(filter(id), { $set: { finalPlacings: byCanonical, updatedAt: now } });
    await logPlatformAudit({ userId: user.userId, userEmail: user.email, category: "tournament", action: "final_placings", resourceType: "rep_tournament", resourceId: tournamentId, summary: `Recorded final placings for ${Object.keys(byCanonical).length} teams`, after: { placings: byCanonical } });
    return NextResponse.json({ ok: true, recorded: Object.keys(byCanonical).length });
  }

  if (b.action === "placings_from_results") {
    // Positions from finished placing games. A game declared a draw gives both teams the higher position (3 v 4 → both 3rd).
    const fx = (await db.collection("rep_tournament_fixtures").find({ tournamentId, phase: "knockout", resultStatus: { $in: ["approved", "submitted"] } }).toArray()) as Doc[];
    const games: PlacingResult[] = [];
    for (const f of fx) {
      const position = placingPosition(f);
      if (!position || !f.homeEntryId || !f.awayEntryId) continue;
      const decision = f.finalDecision as { decidedBy?: string } | undefined;
      const r = (f.result ?? {}) as Doc;
      const h = Number(r.homeScore), a = Number(r.awayScore);
      if (!Number.isFinite(h) || !Number.isFinite(a)) continue;
      let winner: "home" | "away" | null = null;
      if (decision?.decidedBy !== "declared_draw") {
        if (h !== a) winner = h > a ? "home" : "away";
        else { const sh = Number(r.shootoutHomeScore), sa = Number(r.shootoutAwayScore); if (Number.isFinite(sh) && Number.isFinite(sa) && sh !== sa) winner = sh > sa ? "home" : "away"; else continue; }
      }
      games.push({ position, home: String(f.homeEntryId), away: String(f.awayEntryId), winner });
    }
    const byEntry = placingsFromResults(games);
    const byCanonical: Record<string, number> = {};
    for (const e of entries) if (byEntry[e.entryId]) byCanonical[e.canonicalId] = byEntry[e.entryId];
    if (!Object.keys(byCanonical).length) return NextResponse.json({ error: "No finished placing games to take positions from yet." }, { status: 409 });
    const merged = { ...((tournament.finalPlacings as Record<string, number> | undefined) ?? {}), ...byCanonical };
    await db.collection("rep_tournaments").updateOne(filter(id), { $set: { finalPlacings: merged, updatedAt: now } });
    await logPlatformAudit({ userId: user.userId, userEmail: user.email, category: "tournament", action: "final_placings", resourceType: "rep_tournament", resourceId: tournamentId, summary: `Took ${Object.keys(byCanonical).length} final placings from placing games`, after: { placings: byCanonical } });
    return NextResponse.json({ ok: true, recorded: Object.keys(byCanonical).length, placings: merged });
  }

  let prior: Record<string, number> | null = null;
  if (typeof b.priorTournamentId === "string" && b.priorTournamentId) {
    const p = (await db.collection("rep_tournaments").findOne(filter(b.priorTournamentId))) as Doc | null;
    if (p) {
      const ps = await requireRepTournamentResourceAccess(request, p as RepTournamentHostDoc);
      if (ps.response) return ps.response;
    }
    if (p) prior = (p.finalPlacings as Record<string, number> | undefined) ?? null;
    if (!prior) return NextResponse.json({ error: "That tournament has no final placings recorded yet" }, { status: 409 });
  }
  const seeding = seedOrder(entries, prior);

  if (b.action === "suggest") {
    return NextResponse.json({ teamCount: entries.length, options: suggestFormats(entries.length), order: seeding.order, newEntryIds: seeding.newEntryIds, names: nameOf });
  }
  if (b.action === "preview") {
    const option = suggestFormats(entries.length).find((o) => o.id === b.optionId);
    if (!option) return NextResponse.json({ error: "Choose one of the suggested layouts" }, { status: 400 });
    return NextResponse.json({ placement: placeTeams(seeding.order, option), newEntryIds: seeding.newEntryIds, names: nameOf });
  }
  if (b.action === "apply") {
    const placement = b.placement as Placement | undefined;
    if (!placement?.divisions?.length) return NextResponse.json({ error: "Send the placement to apply" }, { status: 400 });
    const bad = validatePlacement(placement, entries.map((e) => e.entryId));
    if (bad) return NextResponse.json({ error: bad }, { status: 400 });
    const seeds = Object.fromEntries(seeding.order.map((e, i) => [e, i + 1]));
    const draw = TournamentDrawStateSchema.parse({ ...mergeDrawState(tournament.draw, {}), structure: "multi_division", format: "multi_division", divisions: divisionsForDraw(placement), seeds, knockoutMatches: [], priorYearTournamentId: prior ? String(b.priorTournamentId) : null });
    await db.collection("rep_tournaments").updateOne(filter(id), { $set: { draw, updatedAt: now } });
    await logPlatformAudit({ userId: user.userId, userEmail: user.email, category: "tournament", action: "draw_plan_apply", resourceType: "rep_tournament", resourceId: tournamentId, summary: `Applied format: ${placement.divisions.length} division(s), ${placement.divisions.reduce((a, d) => a + d.pools.length, 0)} pool(s)`, before: { draw: tournament.draw ?? null }, after: { draw } });
    return NextResponse.json({ ok: true, draw });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
