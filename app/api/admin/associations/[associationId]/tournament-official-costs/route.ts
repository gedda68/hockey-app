// /api/admin/associations/{id}/tournament-official-costs
// What this association owes for its officials at tournaments (and for competition roles it hosts): the daily fee, per diem,
// travel, accommodation and other costs. Another association's official at our tournament is that association's to pay.
//   GET                          → the lines this association pays, and how it is covering them
//   PATCH { payId, days?, perDiemCents?, travelCents?, accommodationCents?, otherCents?, action?: "approve"|"paid" }
//   PUT   { seasonCompetitionId, mode: "annual_fees"|"player_levy", playerCount? } → cover it from annual fees, or a levy on representing players
import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { ENGAGEMENT_COL, FUNDING_COL, levyPerPlayerCents, totalOf, validCosts, type Costs } from "@/lib/officiating/engagementPay";
import { ENTRIES } from "@/lib/finance/server";

type Params = { params: Promise<{ associationId: string }> };
type Doc = Record<string, unknown>;

async function gate(request: NextRequest, params: Params["params"]) {
  const { associationId } = await params;
  const a = await requirePermission(request, "association.fees");
  if (a.response) return { res: a.response } as const;
  const s = await requireResourceAccess(request, "association", associationId);
  if (s.response) return { res: s.response } as const;
  return { associationId, db: (await clientPromise).db(dbName()), userId: String((a.user as { userId?: string }).userId ?? "") } as const;
}

export async function GET(request: NextRequest, { params }: Params) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const g = await gate(request, params);
  if ("res" in g) return g.res;
  const lines = (await g.db.collection(ENGAGEMENT_COL).find({ payerAssociationId: g.associationId }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(2000).toArray()) as Doc[];
  const ids = [...new Set(lines.map((l) => String(l.seasonCompetitionId)))];
  const comps = ids.length ? ((await g.db.collection("season_competitions").find({ seasonCompetitionId: { $in: ids } }, { projection: { seasonCompetitionId: 1, displayName: 1, name: 1 } }).toArray()) as Doc[]) : [];
  const funding = (await g.db.collection(FUNDING_COL).find({ associationId: g.associationId }, { projection: { _id: 0 } }).limit(200).toArray()) as Doc[];
  const competitions = ids.map((id) => {
    const mine = lines.filter((l) => l.seasonCompetitionId === id);
    const totalCents = mine.reduce((n, l) => n + Number(l.totalCents ?? 0), 0);
    const f = funding.find((x) => x.seasonCompetitionId === id) ?? null;
    const c = comps.find((x) => x.seasonCompetitionId === id);
    return { seasonCompetitionId: id, name: String(c?.displayName ?? c?.name ?? id), totalCents, funding: f, suggestedLevyCents: f?.mode === "player_levy" ? levyPerPlayerCents(totalCents, Number(f.playerCount ?? 0)) : null };
  });
  return NextResponse.json({ lines, competitions });
}

async function PATCH_handler(request: NextRequest, { params }: Params) {
  const denied = await areaGuard("fees", "PATCH");
  if (denied) return denied;
  const g = await gate(request, params);
  if ("res" in g) return g.res;
  const b = (await request.json().catch(() => ({}))) as Doc;
  const payId = String(b.payId ?? "");
  const line = (await g.db.collection(ENGAGEMENT_COL).findOne({ payId, payerAssociationId: g.associationId })) as Doc | null;
  if (!line) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (line.status === "paid") return NextResponse.json({ error: "Already paid." }, { status: 409 });
  const c = validCosts(b);
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  const costs: Costs = { days: Number(line.days), dailyFeeCents: Number(line.dailyFeeCents), perDiemCents: Number(line.perDiemCents), travelCents: Number(line.travelCents), accommodationCents: Number(line.accommodationCents), otherCents: Number(line.otherCents), ...c.value };
  const isTournament = line.type === "tournament";
  const totalCents = isTournament ? totalOf(costs) : Number(line.totalCents);
  const now = new Date().toISOString();
  const set: Doc = { ...(isTournament ? costs : {}), totalCents, updatedAt: now };
  if (b.action === "approve") set.status = "approved";
  if (b.action === "paid") {
    if (totalCents <= 0) return NextResponse.json({ error: "Nothing to pay." }, { status: 400 });
    set.status = "paid"; set.paidAt = now; set.paidBy = g.userId;
    // It is this association's expense, recorded in its own books.
    await g.db.collection(ENTRIES).insertOne({ entryId: `fin-${uuidv4()}`, scopeType: "association", scopeId: g.associationId, direction: "expense", date: now.slice(0, 10), grossCents: totalCents, gst: "FRE", categoryId: "exp-tournament-officials", description: `${isTournament ? "Tournament official" : String(line.roleLabel ?? "Competition role")}: ${String(line.displayName)}`, payee: String(line.displayName), reference: String(line.payId), status: "active", createdAt: now, createdBy: g.userId });
  }
  await g.db.collection(ENGAGEMENT_COL).updateOne({ payId }, { $set: set });
  return NextResponse.json({ ok: true, totalCents, status: set.status ?? line.status });
}

async function PUT_handler(request: NextRequest, { params }: Params) {
  const denied = await areaGuard("fees", "PUT");
  if (denied) return denied;
  const g = await gate(request, params);
  if ("res" in g) return g.res;
  const b = (await request.json().catch(() => ({}))) as Doc;
  const seasonCompetitionId = String(b.seasonCompetitionId ?? "");
  if (b.mode !== "annual_fees" && b.mode !== "player_levy") return NextResponse.json({ error: "Choose annual fees or a player levy." }, { status: 400 });
  const playerCount = b.mode === "player_levy" ? Number(b.playerCount ?? 0) : undefined;
  if (b.mode === "player_levy" && (!Number.isInteger(playerCount) || (playerCount as number) < 1 || (playerCount as number) > 5000)) return NextResponse.json({ error: "Enter how many players will be levied." }, { status: 400 });
  if (!(await g.db.collection(ENGAGEMENT_COL).findOne({ seasonCompetitionId, payerAssociationId: g.associationId }, { projection: { _id: 1 } }))) return NextResponse.json({ error: "This association has no officials costs there." }, { status: 404 });
  await g.db.collection(FUNDING_COL).updateOne({ associationId: g.associationId, seasonCompetitionId }, { $set: { associationId: g.associationId, seasonCompetitionId, mode: b.mode, ...(playerCount ? { playerCount } : { playerCount: null }), updatedAt: new Date().toISOString(), updatedBy: g.userId } }, { upsert: true });
  return NextResponse.json({ ok: true });
}

export const PATCH = auditedRoute(PATCH_handler);
export const PUT = auditedRoute(PUT_handler);
