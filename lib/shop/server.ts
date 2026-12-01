// lib/shop/server.ts — products, stock and orders in the database.
import type { Db } from "mongodb";
import { timingSafeEqual } from "node:crypto";
import { getDatabase } from "@/lib/mongodb";
import { getSession, type SessionData } from "@/lib/auth/session";
import { paymentLines, stockNeeds, type Priced, type Product, type Fulfilment, type Address, type Contact } from "@/lib/shop/rules";
import { newTicketCode, type Ticket } from "@/lib/shop/tickets";
import { quotePostage, type Rates } from "@/lib/shop/postage";
import { quoteAusPost } from "@/lib/shop/auspost";

export const PRODUCTS = "shop_products", STOCK = "shop_stock", ORDERS = "shop_orders", TICKETS = "shop_tickets", RATES = "shop_rates", IMAGES = "shop_images";
export type Scope = { type: "club" | "association"; id: string };
export type OrderStatus = "awaiting_payment" | "paid" | "fulfilled" | "cancelled" | "refunded";

export interface Order {
  orderId: string; scopeType: Scope["type"]; scopeId: string; status: OrderStatus; payMode: "online" | "on_pickup";
  buyer: { memberId?: string; clubId?: string; isMember: boolean } & Contact;
  lines: Priced["lines"]; shippingCents: number; subtotalCents: number; totalCents: number; gstCents: number;
  fulfilment: Fulfilment; address?: Address; note?: string; paymentId?: string; paidAt?: string; paidMethod?: string; createdAt: string; fulfilledAt?: string; cancelledAt?: string; refundedAt?: string; payToken?: string;
}

const strip = <T extends { _id?: unknown }>(d: T | null): Omit<T, "_id"> | null => { if (!d) return null; const { _id, ...rest } = d; void _id; return rest; };
export const clean = <T extends { _id?: unknown }>(ds: T[]): Omit<T, "_id">[] => ds.map((d) => strip(d)!);

/** Keeps the stock counters in step with the product's sizes/tickets. Unlimited options have no counter. */
export async function syncStock(db: Db, p: Pick<Product, "productId" | "variants">): Promise<void> {
  for (const v of p.variants) {
    if (v.limit === null) { await db.collection(STOCK).deleteMany({ productId: p.productId, variantId: v.variantId }); continue; }
    const cur = await db.collection(STOCK).findOne({ productId: p.productId, variantId: v.variantId });
    const sold = Number(cur?.sold ?? 0);
    await db.collection(STOCK).updateOne({ productId: p.productId, variantId: v.variantId }, { $set: { productId: p.productId, variantId: v.variantId, sold, limit: v.limit, remaining: Math.max(0, v.limit - sold) } }, { upsert: true });
  }
}

export async function stockFor(db: Db, productIds: string[]): Promise<Map<string, { remaining: number; sold: number }>> {
  const rows = productIds.length ? await db.collection(STOCK).find({ productId: { $in: productIds } }).toArray() : [];
  return new Map(rows.map((r) => [`${r.productId}|${r.variantId}`, { remaining: Number(r.remaining), sold: Number(r.sold) }]));
}

type Need = { productId: string; variantId: string; qty: number };
/** Takes the stock for an order, all or nothing. A counter only moves when enough is left, so two buyers can't both take the last one. */
export async function reserveStock(db: Db, needs: Need[]): Promise<{ ok: true } | { ok: false; productId: string; variantId: string }> {
  const done: Need[] = [];
  for (const n of needs) {
    const limited = await db.collection(STOCK).findOne({ productId: n.productId, variantId: n.variantId });
    if (!limited) { done.push(n); continue; } // unlimited
    const r = await db.collection(STOCK).updateOne({ productId: n.productId, variantId: n.variantId, remaining: { $gte: n.qty } }, { $inc: { remaining: -n.qty, sold: n.qty } });
    if (!r.matchedCount) { await releaseStock(db, done); return { ok: false, productId: n.productId, variantId: n.variantId }; }
    done.push(n);
  }
  return { ok: true };
}
export async function releaseStock(db: Db, needs: Need[]): Promise<void> {
  for (const n of needs) await db.collection(STOCK).updateOne({ productId: n.productId, variantId: n.variantId }, { $inc: { remaining: n.qty, sold: -n.qty } });
}

export async function loadProducts(db: Db, scope: Scope, ids: string[]): Promise<Map<string, Product>> {
  const rows = ids.length ? await db.collection(PRODUCTS).find({ scopeType: scope.type, scopeId: scope.id, productId: { $in: ids } }).toArray() : [];
  return new Map(clean(rows).map((r) => [String(r.productId), r as unknown as Product]));
}

/** Is the signed-in person a member of this club, or of a club in this association? */
export async function isMemberOf(db: Db, session: SessionData | null, scope: Scope): Promise<boolean> {
  if (!session?.memberId) return false;
  const club = String(session.clubId || session.clubSlug || "");
  if (scope.type === "club") return !!club && club === scope.id;
  if (session.associationId === scope.id) return true;
  if (!club) return false;
  const c = await db.collection("clubs").findOne({ id: club }, { projection: { parentAssociationId: 1 } });
  return c?.parentAssociationId === scope.id;
}

/** Constant-time check of the token in an order's pay link. */
export const tokenOk = (a: unknown, b: string): boolean => typeof a === "string" && a.length === b.length && a.length > 0 && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export const newOrderId = () => `ORD-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

export async function sessionOrNull(): Promise<SessionData | null> { try { return await getSession(); } catch { return null; } }
export const dbOf = getDatabase;

/** The payment record for an order, so it shows in My Fees (pending) or the books (paid). */
export function paymentDoc(o: Order, status: "pending" | "paid", method?: string) {
  const lines = paymentLines({ lines: o.lines, shippingCents: o.shippingCents, shippingGstCents: 0, subtotalCents: o.subtotalCents, totalCents: o.totalCents, gstCents: o.gstCents, payMode: o.payMode }, { type: o.scopeType, id: o.scopeId }, o.buyer.clubId);
  const now = new Date();
  return {
    paymentId: `PAY-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 4).toUpperCase()}`,
    ...(o.buyer.memberId ? { memberId: o.buyer.memberId } : {}),
    ...(o.scopeType === "club" ? { clubId: o.scopeId } : o.buyer.clubId ? { clubId: o.buyer.clubId } : {}),
    ...(o.scopeType === "association" ? { owningAssociationId: o.scopeId } : {}),
    amount: o.totalCents / 100, lineItems: lines, status, orderId: o.orderId, description: `Shop order ${o.orderId}`,
    ...(status === "paid" ? { paidDate: now, paymentMethod: method ?? "manual", transactionId: o.orderId } : {}), createdAt: now,
  };
}

/** After a payment is confirmed paid (card, PayPal or by hand), mark any shop order that owns it as paid. */
export async function settleShopOrders(db: Db, paymentIds: string[], method = "card"): Promise<void> {
  if (!paymentIds.length) return;
  await db.collection(ORDERS).updateMany({ paymentId: { $in: paymentIds }, status: "awaiting_payment" }, { $set: { status: "paid", paidAt: new Date().toISOString(), paidMethod: method } });
}

/** One ticket per place on an event line, valid straight away. Whether the order is paid is checked at the door. */
export async function issueTickets(db: Db, order: Order, products: Map<string, Product>, orgName?: string): Promise<Ticket[]> {
  const out: Ticket[] = [];
  for (const l of order.lines) {
    const p = products.get(l.productId);
    if (!p || p.kind !== "event") continue;
    for (let i = 0; i < l.qty; i++) {
      out.push({ ticketId: `TKT-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`, code: newTicketCode(), orderId: order.orderId, scopeType: order.scopeType, scopeId: order.scopeId, productId: p.productId, eventName: p.name, ...(p.eventDate ? { eventDate: p.eventDate } : {}), ...(p.eventPlace ? { eventPlace: p.eventPlace } : {}), variantLabel: l.variantLabel, tierLabel: l.tierLabel, holder: order.buyer.name, ...(l.dob ? { dob: l.dob } : {}), ...(l.age !== undefined ? { age: l.age } : {}), ageBased: l.ageBased, status: "valid", createdAt: new Date().toISOString(), ...(orgName ? { orgName } : {}) });
    }
  }
  if (out.length) await db.collection(TICKETS).insertMany(out.map((t) => ({ ...t })));
  return out;
}
export const voidTickets = (db: Db, orderIds: string[]) => db.collection(TICKETS).updateMany({ orderId: { $in: orderIds }, status: { $ne: "checked_in" } }, { $set: { status: "void" } });

/** Postage for this order: Australia Post when it's set up and answers, else the organisation's rate table, else the product's flat fee. */
export async function shippingFor(db: Db, scope: Scope, grams: number, address: { state: string; postcode: string }): Promise<{ ok: true; cents: number | undefined } | { ok: false; error: string }> {
  const rates = (await db.collection(RATES).findOne({ scopeType: scope.type, scopeId: scope.id })) as unknown as (Rates & { _id?: unknown }) | null;
  if (!rates) return { ok: true, cents: undefined };
  if (rates.auspost) { const q = await quoteAusPost(rates.auspost, address.postcode, grams); if (q.ok) return { ok: true, cents: q.cents }; }
  if (rates.zones?.length) { const q = quotePostage(rates, grams, address.state); return q.ok ? { ok: true, cents: q.value } : { ok: false, error: q.error }; }
  return { ok: true, cents: undefined };
}

/** A payment was refunded in full: close its shop orders and put the stock back. */
export async function refundShopOrders(db: Db, paymentIds: string[]): Promise<void> {
  if (!paymentIds.length) return;
  const orders = (await db.collection(ORDERS).find({ paymentId: { $in: paymentIds }, status: { $in: ["paid", "fulfilled"] } }).toArray()) as unknown as Order[];
  for (const o of orders) {
    await releaseStock(db, stockNeeds(o.lines));
    await db.collection(ORDERS).updateOne({ orderId: o.orderId }, { $set: { status: "refunded", refundedAt: new Date().toISOString() } });
  }
  if (orders.length) await voidTickets(db, orders.map((o) => o.orderId));
}

export { stockNeeds };
