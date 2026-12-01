// /api/admin/shop/{club|association}/{id}/postage   GET   PUT { zones: [{ label, states, bands: [{ upToGrams, price }], perExtraKg }], auspost? }
// How postage is worked out from the weight of an order. With no rates set, each product's flat postage fee is used.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { financeScope } from "@/lib/finance/server";
import { isAusPostConfigured } from "@/lib/shop/auspost";
import { validRates } from "@/lib/shop/postage";
import { RATES } from "@/lib/shop/server";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const d = await f.db.collection(RATES).findOne({ scopeType: f.scope.type, scopeId: f.scope.id });
  return NextResponse.json({ zones: d?.zones ?? [], auspost: d?.auspost ?? null, auspostAvailable: isAusPostConfigured() });
}

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "PUT");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const c = validRates((await request.json().catch(() => ({}))) as Record<string, unknown>);
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  await f.db.collection(RATES).updateOne({ scopeType: f.scope.type, scopeId: f.scope.id }, { $set: { zones: c.value.zones, ...(c.value.auspost ? { auspost: c.value.auspost } : {}), updatedAt: new Date().toISOString(), updatedBy: f.userId }, ...(c.value.auspost ? {} : { $unset: { auspost: "" } }) }, { upsert: true });
  return NextResponse.json({ zones: c.value.zones, auspost: c.value.auspost ?? null });
}
export const PUT = auditedRoute(PUT_handler);
