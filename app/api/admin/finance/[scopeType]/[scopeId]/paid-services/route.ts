// /api/admin/finance/{club|association}/{id}/paid-services
//   GET                                   the services this organisation owes or has paid for
//   POST  { payeePersonId, kind, description, amountCents, serviceDate }   record work to be paid for
//   PATCH { serviceLineId, status: "approved"|"paid"|"cancelled" }
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { financeScope } from "@/lib/finance/server";
import { canMoveService, validService, type ServiceStatus } from "@/lib/payments/paidServices";
import { namesForPeople } from "@/lib/officiating/centralAccess";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };
const COL = "payee_service_lines";

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const lines = await f.db.collection(COL).find({ scopeType: f.scope.type, scopeId: f.scope.id }, { projection: { _id: 0 } }).sort({ serviceDate: -1 }).limit(500).toArray();
  const names = await namesForPeople(f.db, [...new Set(lines.map((l) => String(l.payeePersonId)))]);
  return NextResponse.json({ lines: lines.map((l) => ({ ...l, payeeName: names.get(String(l.payeePersonId)) ?? null })) });
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "POST");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const v = validService((await request.json().catch(() => ({}))) as Record<string, unknown>);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const line = { serviceLineId: `SVC-${randomUUID().slice(0, 8).toUpperCase()}`, scopeType: f.scope.type, scopeId: f.scope.id, ...v.value, status: "pending" as ServiceStatus, createdAt: new Date().toISOString(), createdBy: f.userId };
  await f.db.collection(COL).insertOne({ ...line });
  return NextResponse.json({ line }, { status: 201 });
}

async function PATCH_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "PATCH");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const b = (await request.json().catch(() => ({}))) as { serviceLineId?: string; status?: ServiceStatus };
  const line = b.serviceLineId ? await f.db.collection(COL).findOne({ serviceLineId: b.serviceLineId, scopeType: f.scope.type, scopeId: f.scope.id }) : null;
  if (!line || !b.status) return NextResponse.json({ error: "Service not found." }, { status: 404 });
  if (!canMoveService(line.status as ServiceStatus, b.status)) return NextResponse.json({ error: `A ${line.status} service can't become ${b.status}.` }, { status: 409 });
  const now = new Date().toISOString();
  await f.db.collection(COL).updateOne({ serviceLineId: b.serviceLineId }, { $set: { status: b.status, [`${b.status}At`]: now, [`${b.status}By`]: f.userId } });
  if (b.status === "paid") {
    await f.db.collection("expense_ledger").insertOne({ entryId: `exp-${randomUUID()}`, scopeType: f.scope.type, scopeId: f.scope.id, date: now, amountCents: line.amountCents, gstIncluded: false, gstAmountCents: 0, accountId: null, costCentreId: null, categoryName: "Paid services", description: `${line.kind}: ${line.description} (${line.payeePersonId})`, source: "paid_service", status: "paid", referenceType: "payee_service_line", referenceId: line.serviceLineId, payeeLabel: line.payeePersonId, createdAt: now, createdBy: f.userId });
  }
  return NextResponse.json({ ok: true, status: b.status });
}
export const POST = auditedRoute(POST_handler);
export const PATCH = auditedRoute(PATCH_handler);
