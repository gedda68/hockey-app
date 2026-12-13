// /api/admin/shop/{club|association}/{id}/orders
//   GET [?format=csv|totals]   orders (newest first); csv is the pick list, totals is what to order from the supplier
//   PATCH { orderId, action: "paid"|"fulfilled"|"cancelled"|"refunded", method? }   refunded gives the money back (through the provider for card and PayPal)
import { auditedExport } from "@/lib/audit/auditedExport";
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { csvCell } from "@/lib/finance/books";
import { financeScope } from "@/lib/finance/server";
import { refundPayment } from "@/lib/payments/server";
import { clean, ORDERS, paymentDoc, releaseStock, stockNeeds, voidTickets, type Order } from "@/lib/shop/server";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string }> };
const dollars = (c: number) => (c / 100).toFixed(2);

async function GET_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const orders = clean(await f.db.collection(ORDERS).find({ scopeType: f.scope.type, scopeId: f.scope.id }).sort({ createdAt: -1 }).limit(2000).toArray()) as unknown as Order[];
  const format = request.nextUrl.searchParams.get("format");
  if (format === "csv") {
    const rows = ["Order,Status,Name,Email,Phone,Product,Option,Price,Qty,Date of birth,Total,Pay,Delivery,Address"];
    for (const o of orders.filter((x) => x.status !== "cancelled")) for (const l of o.lines) rows.push([o.orderId, o.status, csvCell(o.buyer.name), csvCell(o.buyer.email), csvCell(o.buyer.phone ?? ""), csvCell(l.productName), csvCell(l.variantLabel), csvCell(l.tierLabel), l.qty, l.dob ?? "", dollars(l.grossCents), o.payMode === "online" ? "online" : "on pickup", o.fulfilment, csvCell(o.address ? `${o.address.name}, ${o.address.line1}, ${o.address.suburb} ${o.address.state} ${o.address.postcode}` : "")].join(","));
    return new NextResponse(`${rows.join("\n")}\n`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="shop-orders-${f.scope.id.replace(/[^\w-]/g, "")}.csv"` } });
  }
  if (format === "totals") {
    const t = new Map<string, number>();
    for (const o of orders.filter((x) => x.status !== "cancelled")) for (const l of o.lines) { const k = `${l.productName} | ${l.variantLabel}`; t.set(k, (t.get(k) ?? 0) + l.qty); }
    return NextResponse.json({ totals: [...t.entries()].map(([k, qty]) => { const [product, option] = k.split(" | "); return { product, option, qty }; }) });
  }
  return NextResponse.json({ orders: orders.slice(0, 500) });
}

async function PATCH_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fees", "PATCH");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const b = (await request.json().catch(() => ({}))) as { orderId?: string; action?: string; method?: string };
  const order = (await f.db.collection(ORDERS).findOne({ orderId: String(b.orderId ?? ""), scopeType: f.scope.type, scopeId: f.scope.id })) as unknown as Order | null;
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  const now = new Date().toISOString();
  const set = (s: Record<string, unknown>) => f.db.collection(ORDERS).updateOne({ orderId: order.orderId }, { $set: s });

  if (b.action === "paid") {
    if (order.status !== "awaiting_payment") return NextResponse.json({ error: "This order isn't waiting for payment." }, { status: 409 });
    const method = ["cash", "bank transfer", "card", "other"].includes(String(b.method)) ? String(b.method) : "other";
    if (order.paymentId) await f.db.collection("payments").updateOne({ paymentId: order.paymentId, status: { $ne: "paid" } }, { $set: { status: "paid", paidDate: new Date(), paymentMethod: method, transactionId: order.orderId, updatedAt: new Date() } });
    else { const pay = paymentDoc(order, "paid", method); await f.db.collection("payments").insertOne(pay); await set({ paymentId: pay.paymentId }); }
    await set({ status: "paid", paidAt: now, paidMethod: method });
  } else if (b.action === "fulfilled") {
    if (order.status === "cancelled" || order.status === "fulfilled") return NextResponse.json({ error: "Nothing to do for this order." }, { status: 409 });
    await set({ status: "fulfilled", fulfilledAt: now, ...(order.status === "awaiting_payment" ? { paidAt: now, paidMethod: "on collection" } : {}) });
    if (order.status === "awaiting_payment") { // handed over and paid on the spot
      if (order.paymentId) await f.db.collection("payments").updateOne({ paymentId: order.paymentId, status: { $ne: "paid" } }, { $set: { status: "paid", paidDate: new Date(), paymentMethod: "on collection", transactionId: order.orderId, updatedAt: new Date() } });
      else { const pay = paymentDoc(order, "paid", "on collection"); await f.db.collection("payments").insertOne(pay); await set({ paymentId: pay.paymentId }); }
    }
  } else if (b.action === "cancelled") {
    if (order.status !== "awaiting_payment") return NextResponse.json({ error: order.status === "paid" || order.status === "fulfilled" ? "This order is paid. Use Refund instead." : "This order is already closed." }, { status: 409 });
    await releaseStock(f.db, stockNeeds(order.lines));
    await voidTickets(f.db, [order.orderId]);
    if (order.paymentId) await f.db.collection("payments").updateOne({ paymentId: order.paymentId, status: "pending" }, { $set: { status: "cancelled", updatedAt: new Date() } });
    await set({ status: "cancelled", cancelledAt: now });
  } else if (b.action === "refunded") {
    if ((order.status !== "paid" && order.status !== "fulfilled") || !order.paymentId) return NextResponse.json({ error: "Only a paid order can be refunded." }, { status: 409 });
    const r = await refundPayment(f.db, order.paymentId, { reason: "Shop order refunded", by: f.userId });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json({ ok: true, viaProvider: r.viaProvider });
  } else return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  return NextResponse.json({ ok: true });
}
export const PATCH = auditedRoute(PATCH_handler);

export const GET = auditedExport(GET_handler, { report: "shop-orders", label: "Shop orders", level: "personal" });
