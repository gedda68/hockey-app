// /api/admin/season-competitions/[seasonCompetitionId]/finals
//   GET   the finals games, what would fill the next ones, and whether the regular season is finished
//   POST  { action: "create", grandFinalDate, startTime?, endTime?, matchMinutes?, pitchIds? }  create every finals game with placeholder teams
//         { action: "rules", tiebreak: "ladder"|"shootout", discipline: "field"|"indoor" } change how drawn games are settled (games not yet played)
//         { action: "confirm", fixtureIds?: string[] }                                         apply the proposed fills (all, or just those games)
//         { action: "remove" }                                                                   delete the finals games, if none has been played
// Fills are always recomputed on the server from the ladder and results; the client only says which to confirm.
import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import type { Db } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { computeSeasonCompetitionStandings } from "@/lib/competitions/standings";
import { finalsPlan, finalsPlanFor, placeFinals } from "@/lib/draw/finals";
import { finalsProblem, readSeasonFormat } from "@/lib/competitions/seasonFormat";
import type { DrawPitch } from "@/lib/draw/generate";
import { shootersPerSide } from "@/lib/competitions/shootoutRules";
import { finalsFixtureDocs, isPlaceholder, proposeFills, teamLabel } from "@/lib/draw/finalsFill";

type Params = { params: Promise<{ seasonCompetitionId: string }> };
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const FX = "league_fixtures";
const strip = (d: Doc) => { const { _id, ...rest } = d; void _id; return rest; };
const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isTime = (s: unknown): s is string => typeof s === "string" && /^\d{2}:\d{2}$/.test(s);

async function state(db: Db, sc: Doc) {
  const all = (await db.collection(FX).find({ seasonCompetitionId: sc.seasonCompetitionId }).toArray()) as Doc[];
  const finals = all.filter((f) => f.matchLevel === "finals").sort((a, b) => (a.finals?.game ?? 0) - (b.finals?.game ?? 0));
  const regular = all.filter((f) => f.matchLevel !== "finals");
  const requiresApproval = Boolean(sc.resultApprovalRequired);
  const done = (f: Doc) => ["cancelled", "postponed"].includes(f.status) ? f.status === "cancelled" : requiresApproval ? f.resultStatus === "approved" : f.status === "completed";
  const regularSeasonDone = regular.length > 0 && regular.every(done);
  const ladder = (await computeSeasonCompetitionStandings({ db, seasonCompetitionId: sc.seasonCompetitionId, ladderRules: sc.ladderRules ?? null, requiresResultApproval: requiresApproval, publishedOnly: false })).map((r) => r.teamId);
  const teamIds = [...new Set(regular.flatMap((f) => [String(f.homeTeamId), String(f.awayTeamId)]))];
  const names = new Map((await db.collection("teams").find({ teamId: { $in: [...teamIds, ...ladder] } }).project({ teamId: 1, name: 1 }).toArray()).map((t) => [String(t.teamId), String(t.name ?? t.teamId)]));
  return { all, finals, regular, ladder, teamCount: teamIds.length, regularSeasonDone, requiresApproval, names, fills: proposeFills(finals, ladder, regularSeasonDone, requiresApproval) };
}

async function guard(request: NextRequest, seasonCompetitionId: string) {
  const auth = await requireAnyPermission(request, ["competitions.manage", "competitions.fixtures"]);
  if (auth.response) return { response: auth.response } as const;
  const db = (await clientPromise).db(dbName());
  const sc = (await db.collection("season_competitions").findOne({ seasonCompetitionId })) as Doc | null;
  if (!sc) return { response: NextResponse.json({ error: "Season competition not found" }, { status: 404 }) } as const;
  const scope = await requireResourceAccess(request, "association", String(sc.owningAssociationId ?? ""));
  if (scope.response) return { response: scope.response } as const;
  return { db, sc, user: auth.user } as const;
}

export async function GET(request: NextRequest, { params }: Params) {
  const { seasonCompetitionId } = await params;
  const denied = await areaGuard("fixtures", "GET");
  if (denied) return denied;
  const g = await guard(request, seasonCompetitionId);
  if ("response" in g) return g.response;
  const s = await state(g.db, g.sc);
  const name = (id: string) => teamLabel(id, (x) => s.names.get(x));
  return NextResponse.json({
    teamCount: s.teamCount, regularSeasonDone: s.regularSeasonDone, plan: s.teamCount >= 2 ? finalsPlanFor(s.teamCount, readSeasonFormat(g.sc.seasonFormat).finals) : null, format: readSeasonFormat(g.sc.seasonFormat).finals,
    games: s.finals.map((f) => ({ ...strip(f), homeLabel: name(String(f.homeTeamId)), awayLabel: name(String(f.awayTeamId)), placeholder: isPlaceholder(f.homeTeamId) || isPlaceholder(f.awayTeamId) })),
    proposals: s.fills.proposals.map((p) => ({ ...p, fromLabel: name(p.from), toLabel: name(p.to) })), blocked: s.fills.blocked, waitingFor: s.fills.waitingFor,
  });
}

export async function POST(request: NextRequest, { params }: Params) {
  const { seasonCompetitionId } = await params;
  const denied = await areaGuard("fixtures", "POST");
  if (denied) return denied;
  const g = await guard(request, seasonCompetitionId);
  if ("response" in g) return g.response;
  const { db, sc, user } = g;
  const b = (await request.json().catch(() => ({}))) as Doc;
  const s = await state(db, sc);
  const now = new Date().toISOString();

  if (b.action === "create") {
    if (s.finals.length) return NextResponse.json({ error: "Finals have already been created. Remove them first if nothing has been played." }, { status: 409 });
    if (!isDay(b.grandFinalDate)) return NextResponse.json({ error: "Give the grand final date" }, { status: 400 });
    if (s.teamCount < 2) return NextResponse.json({ error: "The regular season needs fixtures before finals can be created" }, { status: 409 });
    const format = readSeasonFormat(sc.seasonFormat).finals;
    const problem = finalsProblem(s.teamCount, format);
    if (problem) return NextResponse.json({ error: problem }, { status: 409 });
    const plan = finalsPlan(s.teamCount, format);
    if (!plan.games.length) return NextResponse.json({ error: "This competition is set to have no finals. Change the season format first." }, { status: 409 });
    const venues = await db.collection("association_venues").find({ associationId: String(sc.owningAssociationId), status: "active" }).toArray();
    const pitches: DrawPitch[] = venues.flatMap((v) => ((v.pitches ?? []) as { pitchId: string; label?: string }[]).map((p) => ({ pitchId: p.pitchId, venueId: String(v.venueId), venueName: `${v.name ?? "Venue"}${p.label ? ` · ${p.label}` : ""}`, addressLine: null })));
    const wanted = Array.isArray(b.pitchIds) && b.pitchIds.length ? pitches.filter((p) => (b.pitchIds as string[]).includes(p.pitchId)) : pitches;
    const { placed, unplaced } = placeFinals([{ id: seasonCompetitionId, finals: format, teamCount: s.teamCount, grandFinalDate: b.grandFinalDate, startTime: isTime(b.startTime) ? b.startTime : "09:00", endTime: isTime(b.endTime) ? b.endTime : "17:00" }],
      { pitches: wanted, matchMinutes: Number(b.matchMinutes) > 0 ? Number(b.matchMinutes) : 90, gapMinutes: 15 });
    const baseRound = Math.max(0, ...s.regular.map((f) => Number(f.round) || 0));
    const docs = finalsFixtureDocs({ seasonCompetitionId, competitionId: String(sc.competitionId ?? ""), owningAssociationId: String(sc.owningAssociationId) }, plan.games, baseRound, placed.map((p) => ({ ...p, game: p.game })), user.userId, now, { tiebreak: b.tiebreak === "ladder" ? "ladder" : "shootout", discipline: b.discipline === "indoor" ? "indoor" : "field" });
    await db.collection(FX).insertMany(docs);
    await logPlatformAudit({ userId: user.userId, userEmail: user.email, category: "fixture", action: "finals-create", resourceType: "season_competition", resourceId: seasonCompetitionId, summary: `Created ${docs.length} finals games`, after: { games: docs.length, unplaced: unplaced.length } });
    return NextResponse.json({ ok: true, created: docs.length, unplaced: unplaced.length }, { status: 201 });
  }

  if (b.action === "rules") {
    if (!["ladder", "shootout"].includes(b.tiebreak) || !["field", "indoor"].includes(b.discipline)) return NextResponse.json({ error: "Choose how a draw is settled and field or indoor" }, { status: 400 });
    const r = await db.collection(FX).updateMany({ seasonCompetitionId, matchLevel: "finals", result: null }, { $set: { "finals.tiebreak": b.tiebreak, "finals.discipline": b.discipline, updatedAt: now, updatedBy: user.userId } });
    await logPlatformAudit({ userId: user.userId, userEmail: user.email, category: "fixture", action: "finals-rules", resourceType: "season_competition", resourceId: seasonCompetitionId, summary: `Finals draws settled by ${b.tiebreak}${b.tiebreak === "shootout" ? ` (${shootersPerSide(b.discipline)} shooters a side, ${b.discipline})` : ""}`, after: { tiebreak: b.tiebreak, discipline: b.discipline, games: r.modifiedCount } });
    return NextResponse.json({ ok: true, updated: r.modifiedCount });
  }

  if (b.action === "confirm") {
    const only = Array.isArray(b.fixtureIds) ? new Set((b.fixtureIds as unknown[]).map(String)) : null;
    const chosen = s.fills.proposals.filter((p) => !only || only.has(p.fixtureId));
    if (!chosen.length) return NextResponse.json({ error: "There is nothing to confirm right now" }, { status: 409 });
    for (const p of chosen) {
      await db.collection(FX).updateOne({ fixtureId: p.fixtureId, result: null }, { $set: { [p.side === "home" ? "homeTeamId" : "awayTeamId"]: p.to, updatedAt: now, updatedBy: user.userId } });
    }
    await logPlatformAudit({ userId: user.userId, userEmail: user.email, category: "fixture", action: "finals-fill", resourceType: "season_competition", resourceId: seasonCompetitionId, summary: `Confirmed ${chosen.length} finals team${chosen.length === 1 ? "" : "s"}`, after: { fills: chosen.map((p) => ({ game: p.game, side: p.side, from: p.from, to: p.to })) } });
    return NextResponse.json({ ok: true, applied: chosen.length });
  }

  if (b.action === "remove") {
    if (!s.finals.length) return NextResponse.json({ error: "There are no finals to remove" }, { status: 409 });
    if (s.finals.some((f) => f.result || f.status === "completed")) return NextResponse.json({ error: "A finals game has been played, so the finals can't be removed" }, { status: 409 });
    await db.collection(FX).deleteMany({ seasonCompetitionId, matchLevel: "finals" });
    await logPlatformAudit({ userId: user.userId, userEmail: user.email, category: "fixture", action: "finals-remove", resourceType: "season_competition", resourceId: seasonCompetitionId, summary: `Removed ${s.finals.length} finals games` });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
