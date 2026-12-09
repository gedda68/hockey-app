// /api/admin/finance/{club|association}/{id}/payment-settings   GET   PUT { stripe, paypal, other, payid, transfer, cash }
// How this organisation gets paid. Card and PayPal use the platform's providers but pay into the organisation's own
// Stripe Connect account / PayPal business account when set; PayID, bank transfer, cash and "other" are the organisation's own.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { financeScope } from "@/lib/finance/server";
import { validSettings } from "@/lib/payments/methods";
import { methodsFor, SETTINGS } from "@/lib/payments/server";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };
const read = async (f: Extract<Awaited<ReturnType<typeof financeScope>>, { ok: true }>) => {
  const d = await f.db.collection(SETTINGS).findOne({ scopeType: f.scope.type, scopeId: f.scope.id });
  return { ...(d?.stripe ? { stripe: d.stripe } : {}), ...(d?.paypal ? { paypal: d.paypal } : {}), ...(d?.other ? { other: d.other } : {}), ...(d?.payid ? { payid: d.payid } : {}), ...(d?.transfer ? { transfer: d.transfer } : {}), ...(d?.cash ? { cash: d.cash } : {}) };
};

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const settings = await read(f);
  return NextResponse.json({ settings, open: methodsFor(settings) });
}

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "PUT");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const c = validSettings((await request.json().catch(() => ({}))) as Record<string, unknown>);
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  const missing = Object.fromEntries((["stripe", "paypal", "other", "payid", "transfer", "cash"] as const).filter((k) => !c.value[k]).map((k) => [k, ""]));
  await f.db.collection(SETTINGS).updateOne({ scopeType: f.scope.type, scopeId: f.scope.id }, { $set: { ...c.value, updatedAt: new Date().toISOString(), updatedBy: f.userId }, ...(Object.keys(missing).length ? { $unset: missing } : {}) }, { upsert: true });
  return NextResponse.json({ settings: c.value, open: methodsFor(c.value) });
}
export const PUT = auditedRoute(PUT_handler);
