// /api/admin/season-competitions/{id}/supply
//   GET                          → what each participating association must supply, what it has, and any penalties
//   PUT   { umpires, technical, umpireMinLevel?, technicalMinLevel? } → set the obligation (when the competition is created)
//   POST  { associationId, kind: fine|team_suspension|points_deduction, reason, amountCents?|teamId?, points? } → propose a penalty
//   PATCH { penaltyId, action: apply|waive, note? } → apply it (points come off the ladder, the team is suspended, the fine is recorded) or waive it
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { invalidateStandingsBundleCache } from "@/lib/competitions/standingsReadCache";
import { NO_SUPPLY, PENALTIES_COL, suppliedByAssociation, supplyRows, validPenalty, validSupply, type SupplyRequirements } from "@/lib/officiating/supplyObligations";

type Ctx = { params: Promise<{ seasonCompetitionId: string }> };
type Doc = Record<string, unknown>;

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
    suspendedTeamIds: (g.sc.suspendedTeamIds as string[] | undefined) ?? [],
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
  const b = (await request.json().catch(() => ({}))) as { penaltyId?: unknown; action?: unknown; note?: unknown };
  const penaltyId = String(b.penaltyId ?? ""), action = b.action;
  if (action !== "apply" && action !== "waive") return NextResponse.json({ error: "action must be apply or waive" }, { status: 400 });
  const p = (await g.db.collection(PENALTIES_COL).findOne({ penaltyId, seasonCompetitionId: g.seasonCompetitionId })) as Doc | null;
  if (!p) return NextResponse.json({ error: "Penalty not found" }, { status: 404 });
  if (p.status !== "proposed") return NextResponse.json({ error: `Already ${String(p.status)}.` }, { status: 409 });
  const now = new Date().toISOString();
  if (action === "apply") {
    if (p.kind === "points_deduction") {
      const adjustmentId = `adj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await g.db.collection("season_competitions").updateOne({ seasonCompetitionId: g.seasonCompetitionId }, { $push: { pointsAdjustments: { adjustmentId, teamId: String(p.teamId), points: -Number(p.points), reason: `Officials not supplied: ${String(p.reason)}`, createdAt: now, createdBy: g.userId } } } as never);
      invalidateStandingsBundleCache(g.seasonCompetitionId);
      await g.db.collection(PENALTIES_COL).updateOne({ penaltyId }, { $set: { adjustmentId } });
    } else if (p.kind === "team_suspension") {
      await g.db.collection("season_competitions").updateOne({ seasonCompetitionId: g.seasonCompetitionId }, { $addToSet: { suspendedTeamIds: String(p.teamId) } } as never);
    }
  }
  await g.db.collection(PENALTIES_COL).updateOne({ penaltyId }, { $set: { status: action === "apply" ? "applied" : "waived", decidedAt: now, decidedBy: g.userId, decisionNote: String(b.note ?? "").slice(0, 500) } });
  return NextResponse.json({ ok: true, status: action === "apply" ? "applied" : "waived" });
}

export const PUT = auditedRoute(PUT_handler);
export const POST = auditedRoute(POST_handler);
export const PATCH = auditedRoute(PATCH_handler);
