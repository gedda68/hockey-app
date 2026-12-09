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
import { invalidateStandingsBundleCache } from "@/lib/competitions/standingsReadCache";
import { ENTRIES } from "@/lib/finance/server";
import { validDecision } from "@/lib/competitions/suspensions";
import { NO_SUPPLY, INVOICES_COL, PENALTIES_COL, suppliedByAssociation, supplyRows, validPenalty, validSupply, type SupplyRequirements } from "@/lib/officiating/supplyObligations";

type Ctx = { params: Promise<{ seasonCompetitionId: string }> };
type Doc = Record<string, unknown>;

async function decisionContext(db: import("mongodb").Db, sc: Doc) {
  const fx = (await db.collection("league_fixtures").find({ seasonCompetitionId: String(sc.seasonCompetitionId) }, { projection: { homeTeamId: 1, awayTeamId: 1 } }).limit(3000).toArray()) as Doc[];
  const teams = [...new Set(fx.flatMap((f) => [f.homeTeamId, f.awayTeamId]).filter((t): t is string => typeof t === "string" && !!t))];
  return { teams };
}

async function gate(request: NextRequest, ctx: Ctx) {
  const { seasonCompetitionId } = await ctx.params;
  const { user, response } = await requireAnyPermission(request, ["competitions.manage", "competitions.fixtures"]);
  if (response) return { res: response } as const;
  const db = (await clientPromise).db(dbName());
  const sc = (await db.collection("season_competitions").findOne({ seasonCompetitionId })) as Doc | null;
  if (!sc) return { res: NextResponse.json({ error: "Competition not found" }, { status: 404 }) } as const;
  const scope = await requireResourceAccess(request, "association", String(sc.owningAssociationId));
  if (scope.response) return { res: scope.response } as const;
  return { seasonCompetitionId, sc, db, userId: String((user as { userId?: string }).userId ?? "") } as const;
}

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "GET");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const req = (g.sc.supplyRequirements as SupplyRequirements | undefined) ?? NO_SUPPLY;
  const { associations, supplied } = await suppliedByAssociation(g.db, g.sc, req);
  const names = new Map(((await g.db.collection("associations").find({ associationId: { $in: associations } }, { projection: { associationId: 1, name: 1 } }).toArray()) as Doc[]).map((a) => [String(a.associationId), String(a.name ?? a.associationId)]));
  const penalties = (await g.db.collection(PENALTIES_COL).find({ seasonCompetitionId: g.seasonCompetitionId }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(200).toArray()) as Doc[];
  const fx = (await g.db.collection("league_fixtures").find({ seasonCompetitionId: g.seasonCompetitionId }, { projection: { homeTeamId: 1, awayTeamId: 1 } }).limit(3000).toArray()) as Doc[];
  const teamIds = [...new Set(fx.flatMap((f) => [f.homeTeamId, f.awayTeamId]).filter((t): t is string => typeof t === "string" && !!t))];
  const teamRows = teamIds.length ? ((await g.db.collection("teams").find({ teamId: { $in: teamIds } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).limit(500).toArray()) as Doc[]) : [];
  const teams = teamIds.map((id) => { const t = teamRows.find((x) => x.teamId === id); return { teamId: id, name: String(t?.displayName ?? t?.name ?? id) }; });
  return NextResponse.json({
    teams,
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
  await g.db.collection("season_competitions").updateOne({ seasonCompetitionId: g.seasonCompetitionId }, { $set: { supplyRequirements: v.value, updatedAt: new Date().toISOString(), updatedBy: g.userId } });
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
  const now = new Date().toISOString();
  const effects: Doc = {};
  if ((d.outcome === "suspension" || d.outcome === "suspension_and_fine") && d.teamId && d.unit && d.length) {
    const suspensionId = `sus-${randomUUID()}`;
    await g.db.collection("season_competitions").updateOne({ seasonCompetitionId: g.seasonCompetitionId }, { $push: { teamSuspensions: { suspensionId, teamId: d.teamId, unit: d.unit, length: d.length, startsAt: now, penaltyId, reason: d.reason, decidedAt: now } } } as never);
    effects.suspensionId = suspensionId;
  }
  if (d.fineCents && (d.outcome === "fine" || d.outcome === "suspension_and_fine")) {
    // The hosting (parent) association invoices the fine and records it in its own books.
    const issuer = String(g.sc.owningAssociationId), billed = String(p.associationId);
    const invoiceId = `inv-${randomUUID()}`;
    await g.db.collection(INVOICES_COL).insertOne({ invoiceId, issuerAssociationId: issuer, billedAssociationId: billed, seasonCompetitionId: g.seasonCompetitionId, penaltyId, kind: "fine", amountCents: d.fineCents, description: `Fine: ${d.reason}`, status: "issued", issuedAt: now, issuedBy: g.userId });
    await g.db.collection(ENTRIES).insertOne({ entryId: `fin-${randomUUID()}`, scopeType: "association", scopeId: issuer, direction: "income", date: now.slice(0, 10), grossCents: d.fineCents, gst: "FRE", categoryId: "inc-fines", description: `Fine invoiced to ${billed}: ${d.reason}`.slice(0, 300), payee: billed, reference: invoiceId, status: "active", createdAt: now, createdBy: g.userId });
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
