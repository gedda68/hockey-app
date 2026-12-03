// POST /api/public/shop-orders/{orderId}/pay   { t, method }   start paying an order, signed in or not.
import { requestOrigin } from "@/lib/shop/origin";
import { NextRequest, NextResponse } from "next/server";
import { rateLimitResponse } from "@/lib/rateLimit";
import { getDatabase } from "@/lib/mongodb";
import { isMethod } from "@/lib/payments/methods";
import { startCheckout } from "@/lib/payments/server";
import { ORDERS, tokenOk } from "@/lib/shop/server";

export async function POST(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const limited = rateLimitResponse(request, "shop-pay");
  if (limited) return limited;
  const { orderId } = await params;
  const b = (await request.json().catch(() => ({}))) as { t?: string; method?: unknown };
  if (!isMethod(b.method)) return NextResponse.json({ error: "Choose how to pay." }, { status: 400 });
  const db = await getDatabase();
  const o = await db.collection(ORDERS).findOne({ orderId });
  if (!o || !tokenOk(o.payToken, String(b.t ?? "")) || !o.paymentId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const pay = await db.collection("payments").findOne({ paymentId: o.paymentId });
  if (!pay) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await startCheckout(db, { payments: [pay], method: b.method, origin: requestOrigin(request), returnPath: `/shop-order/${orderId}?t=${encodeURIComponent(String(b.t))}`, payerEmail: String(o.buyer?.email ?? "") || undefined });
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
