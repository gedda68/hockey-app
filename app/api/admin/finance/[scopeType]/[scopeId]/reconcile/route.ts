// POST /api/admin/finance/{club|association}/{id}/reconcile
//   { csv }                                  match a bank statement or Stripe payout file to payments; nothing is changed
//   { csv, confirm: true, paymentIds: [] }   also mark the chosen waiting payments (matched by the file) as paid
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { financeScope } from "@/lib/finance/server";
import { settlePayments } from "@/lib/payments/server";
import { paymentReference } from "@/lib/payments/methods";
import { parseStatement, reconcile, type PayLike } from "@/lib/finance/reconcile";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };
type Doc = Record<string, unknown>;
const query = (t: string, id: string) => (t === "club" ? { clubId: id } : { $or: [{ owningAssociationId: id }, { "lineItems.associationId": id }] });
const MAX_CSV = 600_000;

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "POST");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const b = (await request.json().catch(() => ({}))) as { csv?: string; confirm?: boolean; paymentIds?: string[] };
  const csv = String(b.csv ?? "");
  if (!csv.trim() || csv.length > MAX_CSV) return NextResponse.json({ error: "Choose a CSV file under 600 KB." }, { status: 400 });
  const parsed = parseStatement(csv);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const rows = (await f.db.collection("payments").find({ ...query(f.scope.type, f.scope.id), status: { $in: ["pending", "paid", "partially_refunded"] } }).sort({ createdAt: -1 }).limit(5000).toArray()) as Doc[];
  const pays: PayLike[] = rows.map((p) => ({ paymentId: String(p.paymentId), amountCents: Math.round(Number(p.amount ?? 0) * 100), status: String(p.status), reference: (p.manualReference as string | undefined) ?? paymentReference(String(p.paymentId)), description: String(p.description ?? (p.lineItems as { name?: string }[] | undefined)?.[0]?.name ?? "Payment"), paidDate: p.paidDate ? new Date(p.paidDate as string).toISOString() : null, method: (p.paymentMethod as string | undefined) ?? null }));
  const result = reconcile(parsed.lines, pays);

  let settled = 0;
  if (b.confirm) {
    const allowed = new Set(result.matched.filter((m) => !m.alreadyPaid).map((m) => m.payment.paymentId));
    const chosen = (Array.isArray(b.paymentIds) ? b.paymentIds : []).map(String).filter((id) => allowed.has(id));
    for (const id of chosen) {
      const m = result.matched.find((x) => x.payment.paymentId === id)!;
      const method = (rows.find((p) => p.paymentId === id)?.manualMethod as string | undefined) ?? "transfer";
      const r = await settlePayments(f.db, [id], { method, transactionId: `BANK-${id}`, amountCents: m.line.amountCents });
      if (r.ok) settled += r.settled;
    }
  }
  return NextResponse.json({ lines: parsed.lines.length, ...result, settled });
}
export const POST = auditedRoute(POST_handler);
