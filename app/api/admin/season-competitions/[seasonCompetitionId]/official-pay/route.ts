// /api/admin/season-competitions/{id}/official-pay
//   GET   → tournament fee settings, every official's pay line grouped by the association that pays, and each one's funding choice
//   PUT   { dailyFeeCents, perDiemCentsPerDay } → the tournament's standard daily fee and per diem (same for every official, any role)
//   POST  → create or refresh the pay lines (tournament: one per official; otherwise: competition-wide roles)
// Each official's own association pays and records it (see /api/admin/associations/{id}/tournament-official-costs).
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { requireRepTournamentResourceAccess, type RepTournamentHostDoc } from "@/lib/auth/repTournamentScope";
import { loadOfficialsScope } from "@/lib/officiating/officialsScope";
import { ENGAGEMENT_COL, FUNDING_COL, NO_FEES, generateEngagementPay, validFees, type TournamentFees } from "@/lib/officiating/engagementPay";

type Ctx = { params: Promise<{ seasonCompetitionId: string }> };
type Doc = Record<string, unknown>;

async function gate(request: NextRequest, ctx: Ctx) {
  const { seasonCompetitionId } = await ctx.params;
  const { user, response } = await requireAnyPermission(request, ["competitions.manage", "association.fees", "selection.manage"]);
  if (response) return { res: response } as const;
  const db = (await clientPromise).db(dbName());
  const os = await loadOfficialsScope(db, seasonCompetitionId);
  if (!os) return { res: NextResponse.json({ error: "Competition not found" }, { status: 404 }) } as const;
  const sc = os.doc;
  const scope = os.kind === "rep" ? await requireRepTournamentResourceAccess(request, os.raw as RepTournamentHostDoc) : await requireResourceAccess(request, "association", String(sc.owningAssociationId));
  if (scope.response) return { res: scope.response } as const;
  return { seasonCompetitionId: os.id, os, sc, db, userId: String((user as { userId?: string }).userId ?? "") } as const;
}

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const lines = (await g.db.collection(ENGAGEMENT_COL).find({ seasonCompetitionId: g.seasonCompetitionId }, { projection: { _id: 0 } }).limit(2000).toArray()) as Doc[];
  const funding = (await g.db.collection(FUNDING_COL).find({ seasonCompetitionId: g.seasonCompetitionId }, { projection: { _id: 0 } }).limit(200).toArray()) as Doc[];
  const names = new Map(((await g.db.collection("associations").find({ associationId: { $in: [...new Set(lines.map((l) => String(l.payerAssociationId)))] } }, { projection: { associationId: 1, name: 1 } }).toArray()) as Doc[]).map((a) => [String(a.associationId), String(a.name ?? a.associationId)]));
  const byPayer = new Map<string, { associationId: string; name: string; totalCents: number; paidCents: number; officials: number }>();
  for (const l of lines) {
    const a = String(l.payerAssociationId), cur = byPayer.get(a) ?? { associationId: a, name: names.get(a) ?? a, totalCents: 0, paidCents: 0, officials: 0 };
    cur.totalCents += Number(l.totalCents ?? 0); cur.officials++; if (l.status === "paid") cur.paidCents += Number(l.totalCents ?? 0);
    byPayer.set(a, cur);
  }
  return NextResponse.json({
    tournament: g.os.tournament,
    fees: (g.sc.officialFees as TournamentFees | undefined) ?? NO_FEES,
    lines, payers: [...byPayer.values()].map((p) => ({ ...p, funding: funding.find((f) => f.associationId === p.associationId) ?? null })),
  });
}

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "PUT");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const v = validFees(await request.json().catch(() => ({})));
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  await g.db.collection(g.os.collection).updateOne(g.os.filter, { $set: { officialFees: v.value, updatedAt: new Date().toISOString(), updatedBy: g.userId } });
  return NextResponse.json({ fees: v.value });
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "POST");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const tournament = g.os.tournament;
  return NextResponse.json({ tournament, ...(await generateEngagementPay(g.db, g.sc, tournament, g.userId)) });
}

export const PUT = auditedRoute(PUT_handler);
export const POST = auditedRoute(POST_handler);
