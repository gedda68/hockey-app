// /api/admin/finance/{club|association}/{id}/payments
//   GET                 payments waiting to be confirmed (PayID, transfer, cash) and recent paid ones that can be refunded
//   POST { paymentId, action: "paid", method? }                      confirm money received
//   POST { paymentId, action: "refund", amountCents?, reason? }      refund all or part; card and PayPal go back through the provider
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { financeScope } from "@/lib/finance/server";
import { refundPayment, settlePayments } from "@/lib/payments/server";
import type { Scope } from "@/lib/finance/server";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };
type Doc = Record<string, unknown>;
const ownedBy = (p: Doc, s: Scope): boolean => s.type === "club" ? p.clubId === s.id : p.owningAssociationId === s.id || ((p.lineItems as { associationId?: string }[] | undefined) ?? []).some((l) => l.associationId === s.id);
const query = (s: Scope) => (s.type === "club" ? { clubId: s.id } : { $or: [{ owningAssociationId: s.id }, { "lineItems.associationId": s.id }] });
const slim = (p: Doc) => ({ paymentId: p.paymentId, memberId: p.memberId, description: p.description ?? (p.lineItems as { name?: string }[] | undefined)?.[0]?.name ?? "Payment", amountCents: Math.round(Number(p.amount ?? 0) * 100), status: p.status, method: p.manualMethod ?? p.paymentMethod, reference: p.manualReference, refundedCents: p.refundAmountCents ?? 0, paidDate: p.paidDate, createdAt: p.createdAt });

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const [waiting, recent] = await Promise.all([
    f.db.collection("payments").find({ ...query(f.scope), status: "pending", manualMethod: { $exists: true } }).limit(200).toArray(),
    f.db.collection("payments").find({ ...query(f.scope), status: { $in: ["paid", "partially_refunded", "refunded"] } }).sort({ paidDate: -1 }).limit(100).toArray(),
  ]);
  return NextResponse.json({ waiting: waiting.map(slim), recent: recent.map(slim) });
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "POST");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const b = (await request.json().catch(() => ({}))) as { paymentId?: string; action?: string; method?: string; amountCents?: number; reason?: string };
  const p = (await f.db.collection("payments").findOne({ paymentId: String(b.paymentId ?? "") })) as Doc | null;
  if (!p || !ownedBy(p, f.scope)) return NextResponse.json({ error: "Payment not found" }, { status: 404 });
  if (b.action === "paid") {
    if (p.status !== "pending") return NextResponse.json({ error: "This payment isn't waiting for money." }, { status: 409 });
    const method = ["cash", "transfer", "payid"].includes(String(b.method ?? p.manualMethod)) ? String(b.method ?? p.manualMethod) : "other";
    await settlePayments(f.db, [String(p.paymentId)], { method, transactionId: `MANUAL-${String(p.paymentId)}` });
    return NextResponse.json({ ok: true });
  }
  if (b.action === "refund") {
    const r = await refundPayment(f.db, String(p.paymentId), { requestedCents: b.amountCents === undefined ? undefined : Number(b.amountCents), reason: b.reason, by: f.userId });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json(r);
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
export const POST = auditedRoute(POST_handler);
