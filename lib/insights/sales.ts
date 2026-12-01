// lib/insights/sales.ts
// Sales and events: what sold, what is left, who turned up, how people paid. Pure: documents in, figures out.

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface SalesTotals {
  orders: number; items: number; grossCents: number; gstCents: number; averageOrderCents: number;
  memberOrders: number; publicOrders: number;
  pendingOrders: number; pendingCents: number; cancelledOrders: number; refundedOrders: number; refundedCents: number;
}
export interface ProductSales { productId: string; name: string; kind: string; qty: number; grossCents: number; memberQty: number; publicQty: number; tiers: { label: string; qty: number }[] }
export interface SizeStock { productId: string; product: string; variant: string; sold: number; remaining: number | null; limit: number | null; low: boolean }
export interface EventTurnout { productId: string; name: string; eventDate?: string; sold: number; checkedIn: number; noShows: number; unpaid: number; voided: number; turnoutPct: number | null; tiers: { label: string; count: number }[] }
export interface SalesReport {
  period: { from: string; to: string };
  totals: SalesTotals;
  byProduct: ProductSales[];
  stock: SizeStock[];
  byMonth: { month: string; orders: number; grossCents: number }[];
  payMix: { method: string; orders: number; grossCents: number; sharePct: number }[];
  events: EventTurnout[];
}

const SOLD = new Set(["paid", "fulfilled"]);
/** The playing zone is Brisbane (UTC+10, no daylight saving). */
const dayOf = (iso: string) => new Date(Date.parse(iso) + 10 * 3600_000).toISOString().slice(0, 10);
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
const bump = <K>(m: Map<K, number>, k: K, n: number) => m.set(k, (m.get(k) ?? 0) + n);
export const LOW_STOCK = 3;

export function salesReport(o: { orders: Doc[]; tickets?: Doc[]; stock?: Doc[]; products?: Doc[]; from: string; to: string; now?: Date }): SalesReport {
  const now = o.now ?? new Date();
  const inRange = (iso?: string) => { if (!iso) return false; const d = dayOf(iso); return d >= o.from && d <= o.to; };
  const orders = o.orders.filter((x) => inRange(x.createdAt));
  const productName = new Map((o.products ?? []).map((p) => [String(p.productId), String(p.name ?? "")]));

  const totals: SalesTotals = { orders: 0, items: 0, grossCents: 0, gstCents: 0, averageOrderCents: 0, memberOrders: 0, publicOrders: 0, pendingOrders: 0, pendingCents: 0, cancelledOrders: 0, refundedOrders: 0, refundedCents: 0 };
  const prod = new Map<string, ProductSales & { tierMap: Map<string, number> }>();
  const month = new Map<string, { orders: number; grossCents: number }>();
  const pay = new Map<string, { orders: number; grossCents: number }>();
  const soldBy = new Map<string, number>(); // productId|variantId -> qty

  for (const ord of orders) {
    const total = Number(ord.totalCents ?? 0);
    if (ord.status === "cancelled") { totals.cancelledOrders++; continue; }
    if (ord.status === "refunded") { totals.refundedOrders++; totals.refundedCents += total; continue; }
    if (ord.status === "awaiting_payment") { totals.pendingOrders++; totals.pendingCents += total; continue; }
    if (!SOLD.has(String(ord.status))) continue;
    totals.orders++; totals.grossCents += total; totals.gstCents += Number(ord.gstCents ?? 0);
    if (ord.buyer?.isMember) totals.memberOrders++; else totals.publicOrders++;
    const m = dayOf(String(ord.createdAt)).slice(0, 7);
    const mm = month.get(m) ?? { orders: 0, grossCents: 0 }; mm.orders++; mm.grossCents += total; month.set(m, mm);
    const method = String(ord.paidMethod ?? "unknown");
    const pp = pay.get(method) ?? { orders: 0, grossCents: 0 }; pp.orders++; pp.grossCents += total; pay.set(method, pp);
    for (const l of (ord.lines as Doc[] | undefined) ?? []) {
      const qty = Number(l.qty ?? 0);
      totals.items += qty;
      const id = String(l.productId);
      const p = prod.get(id) ?? { productId: id, name: String(l.productName ?? productName.get(id) ?? id), kind: "merch", qty: 0, grossCents: 0, memberQty: 0, publicQty: 0, tiers: [], tierMap: new Map() };
      p.qty += qty; p.grossCents += Number(l.grossCents ?? 0);
      if (ord.buyer?.isMember) p.memberQty += qty; else p.publicQty += qty;
      bump(p.tierMap, String(l.tierLabel ?? "Standard"), qty);
      prod.set(id, p);
      bump(soldBy, `${id}|${l.variantId}`, qty);
    }
  }
  totals.averageOrderCents = totals.orders ? Math.round(totals.grossCents / totals.orders) : 0;

  const kindOf = new Map((o.products ?? []).map((p) => [String(p.productId), String(p.kind ?? "merch")]));
  const byProduct = [...prod.values()].map(({ tierMap, ...p }) => ({ ...p, kind: kindOf.get(p.productId) ?? p.kind, tiers: [...tierMap].map(([label, qty]) => ({ label, qty })).sort((a, b) => b.qty - a.qty) })).sort((a, b) => b.grossCents - a.grossCents);

  const stock: SizeStock[] = (o.stock ?? []).map((s) => {
    const limit = typeof s.limit === "number" ? s.limit : null;
    const remaining = limit == null ? null : Number(s.remaining ?? 0);
    return { productId: String(s.productId), product: productName.get(String(s.productId)) ?? String(s.productId), variant: String(s.label ?? s.variantLabel ?? s.variantId), sold: Number(s.sold ?? soldBy.get(`${s.productId}|${s.variantId}`) ?? 0), remaining, limit, low: remaining != null && remaining <= LOW_STOCK };
  }).sort((a, b) => Number(b.low) - Number(a.low) || a.product.localeCompare(b.product));

  const payMix = [...pay].map(([method, v]) => ({ method, orders: v.orders, grossCents: v.grossCents, sharePct: pct(v.grossCents, totals.grossCents) })).sort((a, b) => b.grossCents - a.grossCents);

  // Events: turnout from tickets
  const orderStatus = new Map(o.orders.map((x) => [String(x.orderId), String(x.status)]));
  const ev = new Map<string, EventTurnout & { tierMap: Map<string, number> }>();
  for (const t of o.tickets ?? []) {
    const id = String(t.productId);
    const e = ev.get(id) ?? { productId: id, name: String(t.eventName ?? productName.get(id) ?? id), eventDate: t.eventDate ? String(t.eventDate) : undefined, sold: 0, checkedIn: 0, noShows: 0, unpaid: 0, voided: 0, turnoutPct: null, tiers: [], tierMap: new Map() };
    if (t.status === "void") { e.voided++; ev.set(id, e); continue; }
    e.sold++;
    bump(e.tierMap, String(t.tierLabel ?? "Standard"), 1);
    const paid = SOLD.has(orderStatus.get(String(t.orderId)) ?? "");
    if (!paid) e.unpaid++;
    if (t.status === "checked_in") e.checkedIn++;
    else if (paid && e.eventDate && Date.parse(e.eventDate) < now.getTime()) e.noShows++;
    ev.set(id, e);
  }
  const events = [...ev.values()].map(({ tierMap, ...e }) => ({ ...e, turnoutPct: e.eventDate && Date.parse(e.eventDate) < now.getTime() && e.sold ? pct(e.checkedIn, e.sold) : null, tiers: [...tierMap].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count) })).sort((a, b) => String(b.eventDate ?? "").localeCompare(String(a.eventDate ?? "")));

  return { period: { from: o.from, to: o.to }, totals, byProduct, stock, byMonth: [...month].sort(([a], [b]) => a.localeCompare(b)).map(([m, v]) => ({ month: m, ...v })), payMix, events };
}
