// GET/PUT /api/admin/associations/[associationId]/technical-pay-schedule
// What each technical role is paid per match, by level. Like the umpire schedule.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { loadTechRoles } from "@/lib/officiating/technicalRegister";
import { loadLadder } from "@/lib/credentials/access";
import { TECH_PAY_COL, validTechRates } from "@/lib/officiating/technicalPay";

type Params = { params: Promise<{ associationId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const { associationId } = await params;
  const a = await requirePermission(request, "association.fees");
  if (a.response) return a.response;
  const s = await requireResourceAccess(request, "association", associationId);
  if (s.response) return s.response;
  const db = (await clientPromise).db(dbName());
  const [doc, roles, ladder] = await Promise.all([db.collection(TECH_PAY_COL).findOne({ associationId }, { projection: { _id: 0 } }), loadTechRoles(db, associationId), loadLadder(db, associationId, "technical")]);
  return NextResponse.json({ associationId, rates: (doc?.rates as unknown[]) ?? [], competitionRates: (doc?.competitionRates as unknown[]) ?? [], defaultCurrency: doc?.defaultCurrency ?? "AUD", roles, levels: ladder });
}

async function PUT_handler(request: NextRequest, { params }: Params) {
  const denied = await areaGuard("fees", "PUT");
  if (denied) return denied;
  const { associationId } = await params;
  const a = await requirePermission(request, "association.fees");
  if (a.response) return a.response;
  const s = await requireResourceAccess(request, "association", associationId);
  if (s.response) return s.response;
  const db = (await clientPromise).db(dbName());
  const body = (await request.json().catch(() => ({}))) as { rates?: unknown; competitionRates?: unknown };
  const roles = await loadTechRoles(db, associationId);
  const v = validTechRates(body.rates, roles.map((r) => r.key));
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const cr = validTechRates(body.competitionRates ?? [], roles.map((r) => r.key));
  if (!cr.ok) return NextResponse.json({ error: cr.error }, { status: 400 });
  await db.collection(TECH_PAY_COL).updateOne({ associationId }, { $set: { associationId, rates: v.value, competitionRates: cr.value, defaultCurrency: "AUD", updatedAt: new Date().toISOString(), updatedBy: String((a.user as { userId?: string }).userId ?? "") } }, { upsert: true });
  return NextResponse.json({ rates: v.value, competitionRates: cr.value });
}

export const PUT = auditedRoute(PUT_handler);
