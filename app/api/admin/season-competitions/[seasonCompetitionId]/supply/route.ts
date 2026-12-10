// /api/admin/season-competitions/{id}/supply
//   GET                          → what each participating association must supply, what it has, and any penalties
//   PUT   { umpires, technical, umpireMinLevel?, technicalMinLevel? } → set the obligation (when the competition is created)
//   POST  { associationId, kind: fine|team_suspension|points_deduction, reason, amountCents?|teamId?, points? } → propose a penalty
//   PATCH { penaltyId, outcome, reason, attendees, meetingAt?, teamId?, unit?, length?, fineCents?, points? } → record the panel's decision. Nothing is enforced until then.
//         A suspension runs for games or days; a fine is invoiced by the hosting association and recorded in its books; no further action is kept on record.
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { requireRepTournamentResourceAccess, type RepTournamentHostDoc } from "@/lib/auth/repTournamentScope";
import { loadOfficialsScope } from "@/lib/officiating/officialsScope";
import { invalidateStandingsBundleCache } from "@/lib/competitions/standingsReadCache";
import { issueFine } from "@/lib/finance/fines";
import { validDecision } from "@/lib/competitions/suspensions";
import { NO_SUPPLY, PENALTIES_COL, suppliedByAssociation, supplyRows, validPenalty, validSupply, type SupplyRequirements } from "@/lib/officiating/supplyObligations";

type Ctx = { params: Promise<{ seasonCompetitionId: string }> };
type Doc = Record<string, unknown>;

async function decisionContext(db: import("mongodb").Db, sc: Doc) {
  if (sc._rep) { // a tournament's teams are its entries
    const es = (await db.collection("team_tournament_entries").find({ tournamentId: String(sc.seasonCompetitionId) }, { projection: { entryId: 1 } }).limit(500).toArray()) as Doc[];
    return { teams: es.map((e) => String(e.entryId)) };
  }
  const fx = (await db.collection("league_fixtures").find({ seasonCompetitionId: String(sc.seasonCompetitionId) }, { projection: { homeTeamId: 1, awayTeamId: 1 } }).limit(3000).toArray()) as Doc[];
  const teams = [...new Set(fx.flatMap((f) => [f.homeTeamId, f.awayTeamId]).filter((t): t is string => typeof t === "string" && !!t))];
  return { teams };
}

async function gate(request: NextRequest, ctx: Ctx) {
  const { seasonCompetitionId: askedId } = await ctx.params;
  const { user, response } = await requireAnyPermission(request, ["competitions.manage", "competitions.fixtures", "selection.manage"]);
  if (response) return { res: response } as const;
  const db = (await clientPromise).db(dbName());
  const os = await loadOfficialsScope(db, askedId);
  if (!os) return { res: NextResponse.json({ error: "Competition not found" }, { status: 404 }) } as const;
  const sc = os.doc;
  const scope = os.kind === "rep" ? await requireRepTournamentResourceAccess(request, os.raw as RepTournamentHostDoc) : await requireResourceAccess(request, "association", String(sc.owningAssociationId));
  if (scope.response) return { res: scope.response } as const;
  return { seasonCompetitionId: os.id, os, sc, db, userId: String((user as { userId?: string }).userId ?? "") } as const;
}

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "GET");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const req = (g.sc.supplyRequirements as SupplyRequirements | undefined) ?? NO_SUPPLY;
  const { associations, supplied } = await suppliedByAssociation(g.db, g.sc, req);
  const names = new Map(((await g.db.collection("associations").find({ associationId: { $in: associations } }, { projection: { associationId: 1, name: 1 } }).toArray()) as Doc[]).map((a) => [String(a.associationId), String(a.name ?? a.associationId)]));
  let repTeams: { teamId: string; name: string }[] | null = null;
  const penalties = (await g.db.collection(PENALTIES_COL).find({ seasonCompetitionId: g.seasonCompetitionId }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(200).toArray()) as Doc[];
  if (g.os.kind === "rep") {
    const es = (await g.db.collection("team_tournament_entries").find({ tournamentId: g.seasonCompetitionId }, { projection: { entryId: 1, teamName: 1 } }).limit(500).toArray()) as Doc[];
    repTeams = es.map((e) => ({ teamId: String(e.entryId), name: String(e.teamName ?? e.entryId) }));
  }
  const fx = g.os.kind === "rep" ? [] : ((await g.db.collection("league_fixtures").find({ seasonCompetitionId: g.seasonCompetitionId }, { projection: { homeTeamId: 1, awayTeamId: 1 } }).limit(3000).toArray()) as Doc[]);
  const teamIds = [...new Set(fx.flatMap((f) => [f.homeTeamId, f.awayTeamId]).filter((t): t is string => typeof t === "string" && !!t))];
  const teamRows = teamIds.length ? ((await g.db.collection("teams").find({ teamId: { $in: teamIds } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).limit(500).toArray()) as Doc[]) : [];
  const teams = teamIds.map((id) => { const t = teamRows.find((x) => x.teamId === id); return { teamId: id, name: String(t?.displayName ?? t?.name ?? id) }; });
  return NextResponse.json({
    tournament: g.os.kind === "rep",
    teams: repTeams ?? teams,
    requirements: req,
    associations: supplyRows(req, associations, supplied).map((r) => ({ ...r, name: names.get(r.associationId) ?? r.associationId })),
    penalties,
    suspensions: (g.sc.teamSuspensions as unknown[] | undefined) ?? [],
  });
}

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "PUT");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const v = validSupply(await request.json().catch(() => ({})));
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  await g.db.collection(g.os.collection).updateOne(g.os.filter, { $set: { supplyRequirements: v.value, updatedAt: new Date().toISOString(), updatedBy: g.userId } });
  return NextResponse.json({ requirements: v.value });
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "POST");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const req = (g.sc.supplyRequirements as SupplyRequirements | undefined) ?? NO_SUPPLY;
  const { associations } = await suppliedByAssociation(g.db, g.sc, req);
  const v = validPenalty(await request.json().catch(() => ({})), associations);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const penaltyId = `pen-${randomUUID()}`;
  await g.db.collection(PENALTIES_COL).insertOne({ penaltyId, seasonCompetitionId: g.seasonCompetitionId, owningAssociationId: String(g.sc.owningAssociationId), ...v.value, status: "proposed", createdAt: new Date().toISOString(), createdBy: g.userId });
  return NextResponse.json({ penaltyId }, { status: 201 });
}

async function PATCH_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "PATCH");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const b = (await request.json().catch(() => ({}))) as Doc;
  const penaltyId = String(b.penaltyId ?? "");
  const p = (await g.db.collection(PENALTIES_COL).findOne({ penaltyId, seasonCompetitionId: g.seasonCompetitionId })) as Doc | null;
  if (!p) return NextResponse.json({ error: "Penalty not found" }, { status: 404 });
  if (p.status !== "proposed") return NextResponse.json({ error: "A decision has already been recorded." }, { status: 409 });
  const { teams } = await decisionContext(g.db, g.sc);
  const v = validDecision(b, teams);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const d = v.value;
  if (g.os.kind === "rep" && d.outcome === "points_deduction") return NextResponse.json({ error: "A tournament has no ladder points to deduct. Choose a suspension or a fine." }, { status: 400 });
  const now = new Date().toISOString();
  const effects: Doc = {};
  if ((d.outcome === "suspension" || d.outcome === "suspension_and_fine") && d.teamId && d.unit && d.length) {
    const suspensionId = `sus-${randomUUID()}`;
    await g.db.collection(g.os.collection).updateOne(g.os.filter, { $push: { teamSuspensions: { suspensionId, teamId: d.teamId, unit: d.unit, length: d.length, startsAt: now, penaltyId, reason: d.reason, decidedAt: now, ...(d.goalsConceded !== undefined ? { goalsConceded: d.goalsConceded } : {}) } } } as never);
    effects.suspensionId = suspensionId;
  }
  if (d.fineCents && (d.outcome === "fine" || d.outcome === "suspension_and_fine")) {
    // The hosting (parent) association invoices the fine and records it as income; the fined association records the expense and is told.
    const { invoiceId } = await issueFine(g.db, { issuerAssociationId: String(g.sc.owningAssociationId), billedAssociationId: String(p.associationId), amountCents: d.fineCents, description: d.reason, seasonCompetitionId: g.seasonCompetitionId, penaltyId, by: g.userId });
    effects.invoiceId = invoiceId;
  }
  if (d.outcome === "points_deduction" && d.teamId && d.points) {
    const adjustmentId = `adj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await g.db.collection("season_competitions").updateOne({ seasonCompetitionId: g.seasonCompetitionId }, { $push: { pointsAdjustments: { adjustmentId, teamId: d.teamId, points: -d.points, reason: `Officials not supplied: ${d.reason}`, createdAt: now, createdBy: g.userId } } } as never);
    invalidateStandingsBundleCache(g.seasonCompetitionId);
    effects.adjustmentId = adjustmentId;
  }
  // "No further action" is still kept: a possible suspension or fine was considered, for future reference.
  await g.db.collection(PENALTIES_COL).updateOne({ penaltyId }, { $set: { status: d.outcome === "no_further_action" ? "noted" : "decided", decision: d, decidedAt: now, decidedBy: g.userId, ...effects } });
  return NextResponse.json({ ok: true, status: d.outcome === "no_further_action" ? "noted" : "decided", ...effects });
}

export const PUT = auditedRoute(PUT_handler);
export const POST = auditedRoute(POST_handler);
export const PATCH = auditedRoute(PATCH_handler);
