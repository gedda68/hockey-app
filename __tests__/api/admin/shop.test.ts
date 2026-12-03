import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeDb } from "../../helpers/fakeDb";

let current: ReturnType<typeof fakeDb>;
let session: Record<string, unknown> | null = null;

vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => current.db, default: Promise.resolve({ db: () => current.db }) }));
vi.mock("@/lib/access/enforce", () => ({ areaGuard: async () => null }));
vi.mock("@/lib/audit/auditedRoute", () => ({ auditedRoute: (h: unknown) => h }));
vi.mock("@/lib/rateLimit", () => ({ rateLimitResponse: () => null }));
vi.mock("@/lib/email/client", () => ({ sendEmail: async () => ({ success: true }) }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => session }));
vi.mock("@/lib/auth/middleware", () => ({
  requireAnyPermission: async () => ({ user: { userId: "u-treasurer" } }),
  requireResourceAccess: async () => ({ user: {} }),
}));

import { GET as getShop } from "@/app/api/public/shop/[scopeType]/[scopeId]/route";
import { POST as placeOrder } from "@/app/api/public/shop/[scopeType]/[scopeId]/orders/route";
import { GET as listProducts, POST as addProduct, PUT as editProduct, DELETE as stopProduct } from "@/app/api/admin/shop/[scopeType]/[scopeId]/products/route";
import { GET as listOrders, PATCH as patchOrder } from "@/app/api/admin/shop/[scopeType]/[scopeId]/orders/route";
import { rowsFromPayments } from "@/lib/finance/books";
import { settleShopOrders } from "@/lib/shop/server";

const p = (type = "club", id = "c1") => ({ params: Promise.resolve({ scopeType: type, scopeId: id }) });
const r = (path: string, method = "GET", body?: unknown) => new NextRequest(`http://x/api/${path}`, { method, body: body ? JSON.stringify(body) : undefined });
const shirt = { kind: "merch", name: "Shirt", variants: [{ label: "M", limit: 2 }], tiers: [{ label: "Price", price: 44 }], shipping: true, shippingFee: 9.9 };
const guest = { name: "Gus", email: "gus@x.com" };

async function setup(extra: Record<string, unknown> = {}) {
  const res = await addProduct(r("admin/shop/club/c1/products", "POST", { ...shirt, ...extra }), p());
  const { product } = await res.json();
  return product as { productId: string; variants: { variantId: string }[] };
}

beforeEach(() => {
  session = null;
  current = fakeDb({ clubs: [{ id: "c1", name: "Northside HC", parentAssociationId: "a1" }], associations: [{ associationId: "a1", name: "Brisbane HA" }], members: [{ memberId: "m1", personalInfo: { firstName: "Sam", lastName: "Lee" }, contact: { primaryEmail: "sam@x.com" } }], payment_settings: [{ scopeType: "club", scopeId: "c1", cash: { note: "At training" } }, { scopeType: "association", scopeId: "a1", cash: { note: "At the office" } }], payments: [], shop_products: [], shop_stock: [], shop_orders: [] });
});

describe("shop products", () => {
  it("adds a product with stock and shows it on the public shop with what is left", async () => {
    const prod = await setup();
    expect(current.data.shop_stock[0]).toMatchObject({ remaining: 2, sold: 0, limit: 2 });
    const j = await (await getShop(r("public/shop/club/c1"), p())).json();
    expect(j.name).toBe("Northside HC");
    expect(j.products[0]).toMatchObject({ productId: prod.productId, state: "open" });
    expect(j.products[0].variants[0].remaining).toBe(2);
    expect(j.viewer).toEqual({ signedIn: false, isMember: false });
  });
  it("rejects a bad product, and unknown shops", async () => {
    expect((await addProduct(r("x", "POST", { ...shirt, tiers: [] }), p())).status).toBe(400);
    expect((await getShop(r("x"), p("club", "nope"))).status).toBe(404);
    expect((await getShop(r("x"), p("team", "t"))).status).toBe(404);
  });
  it("switches a product off so it leaves the public shop, and keeps stock in step when edited", async () => {
    const prod = await setup();
    await editProduct(r(`x?productId=${prod.productId}`, "PUT", { ...shirt, variants: [{ variantId: prod.variants[0].variantId, label: "M", limit: 10 }] }), p());
    expect(current.data.shop_stock[0]).toMatchObject({ limit: 10, remaining: 10 });
    await stopProduct(r(`x?productId=${prod.productId}`, "DELETE"), p());
    expect((await (await getShop(r("x"), p())).json()).products).toHaveLength(0);
    expect((await (await listProducts(r("x"), p())).json()).products).toHaveLength(1);
  });
});

describe("orders", () => {
  it("lets a guest order for pickup, pay later, and takes the stock", async () => {
    const prod = await setup();
    const res = await placeOrder(r("x", "POST", { lines: [{ productId: prod.productId, variantId: prod.variants[0].variantId, qty: 2 }], contact: guest }), p());
    expect(res.status).toBe(201);
    const { order } = await res.json();
    expect(order).toMatchObject({ payMode: "online", totalCents: 8800, status: "awaiting_payment" });
    expect(order.payUrl).toMatch(/\/shop-order\/ORD-.+\?t=[0-9a-f]{36}$/);
    expect(current.data.payments[0]).toMatchObject({ status: "pending", amount: 88 });
    expect(current.data.payments[0].memberId).toBeUndefined();
    expect(current.data.shop_stock[0]).toMatchObject({ remaining: 0, sold: 2 });
    const again = await placeOrder(r("x", "POST", { lines: [{ productId: prod.productId, variantId: prod.variants[0].variantId, qty: 1 }], contact: guest }), p());
    expect(again.status).toBe(409);
  });
  it("adds a signed-in member's order to their fees, and the card flow settles it", async () => {
    const prod = await setup();
    session = { memberId: "m1", clubId: "c1" };
    expect((await (await getShop(r("x"), p())).json()).viewer).toEqual({ signedIn: true, isMember: true });
    const { order } = await (await placeOrder(r("x", "POST", { lines: [{ productId: prod.productId, variantId: prod.variants[0].variantId, qty: 1 }] }), p())).json();
    expect(order.payMode).toBe("online");
    expect(current.data.payments[0]).toMatchObject({ memberId: "m1", clubId: "c1", status: "pending", amount: 39.6, orderId: order.orderId }); // $44.00 less the 10% member discount
    expect(current.data.shop_orders[0].lines[0]).toMatchObject({ unitCents: 4400, memberDiscountCents: 440, grossCents: 3960 });
    expect(current.data.shop_orders[0].buyer).toMatchObject({ name: "Sam Lee", email: "sam@x.com", isMember: true });
    current.data.payments[0].status = "paid";
    await settleShopOrders(current.db, [order.paymentId]);
    expect(current.data.shop_orders[0]).toMatchObject({ status: "paid", paidMethod: "card" });
  });
  it("needs an address to post, and a valid contact", async () => {
    const prod = await setup();
    const line = [{ productId: prod.productId, variantId: prod.variants[0].variantId, qty: 1 }];
    expect((await placeOrder(r("x", "POST", { lines: line, contact: guest, fulfilment: "ship" }), p())).status).toBe(400);
    expect((await placeOrder(r("x", "POST", { lines: line, contact: { name: "", email: "x" } }), p())).status).toBe(400);
    expect(current.data.shop_stock[0].remaining).toBe(2);
    const ok = await placeOrder(r("x", "POST", { lines: line, contact: guest, fulfilment: "ship", address: { name: "Gus", line1: "1 St", suburb: "Bris", state: "QLD", postcode: "4000" } }), p());
    expect((await ok.json()).order.totalCents).toBe(4400 + 990);
  });
  it("pays a pickup order into the books when the treasurer marks it paid; cancelling returns stock", async () => {
    const prod = await setup();
    const make = async () => (await (await placeOrder(r("x", "POST", { lines: [{ productId: prod.productId, variantId: prod.variants[0].variantId, qty: 1 }], contact: guest }), p())).json()).order.orderId as string;
    const a = await make(), b = await make();
    expect(current.data.shop_stock[0].remaining).toBe(0);
    expect((await patchOrder(r("x", "PATCH", { orderId: b, action: "cancelled" }), p())).status).toBe(200);
    expect(current.data.shop_stock[0].remaining).toBe(1);
    expect((await patchOrder(r("x", "PATCH", { orderId: a, action: "paid", method: "cash" }), p())).status).toBe(200);
    expect(current.data.payments[0]).toMatchObject({ status: "paid", paymentMethod: "cash", clubId: "c1" });
    const rows = rowsFromPayments(current.data.payments as never, { type: "club", id: "c1" });
    expect(rows[0]).toMatchObject({ categoryId: "inc-merchandise", grossCents: 4400, gstCents: 400 });
    expect((await patchOrder(r("x", "PATCH", { orderId: a, action: "cancelled" }), p())).status).toBe(409);
    expect((await patchOrder(r("x", "PATCH", { orderId: a, action: "fulfilled" }), p())).status).toBe(200);
    expect((await patchOrder(r("x", "PATCH", { orderId: "nope", action: "paid" }), p())).status).toBe(404);
  });
  it("collecting an unpaid order records the payment", async () => {
    const prod = await setup();
    const id = (await (await placeOrder(r("x", "POST", { lines: [{ productId: prod.productId, variantId: prod.variants[0].variantId, qty: 1 }], contact: guest }), p())).json()).order.orderId;
    await patchOrder(r("x", "PATCH", { orderId: id, action: "fulfilled" }), p());
    expect(current.data.shop_orders[0].status).toBe("fulfilled");
    expect(current.data.payments[0].status).toBe("paid");
  });
  it("gives an association shop's income to the association's books", async () => {
    const res = await addProduct(r("x", "POST", { kind: "event", name: "Presentation night", eventDate: "2026-12-20T18:00", variants: [{ label: "Ticket" }], tiers: [{ label: "Member", price: 50, who: "members" }, { label: "Public", price: 70, who: "non-members" }] }), p("association", "a1"));
    const { product } = await res.json();
    session = { memberId: "m1", clubId: "c1" };
    const o = await (await placeOrder(r("x", "POST", { lines: [{ productId: product.productId, variantId: product.variants[0].variantId, qty: 1 }] }), p("association", "a1"))).json();
    expect(o.order.totalCents).toBe(5000);
    const pay = current.data.payments[0];
    expect(pay).toMatchObject({ clubId: "c1", owningAssociationId: "a1" });
    expect(pay.lineItems[0]).toMatchObject({ type: "association", associationId: "a1", categoryId: "inc-fundraising" });
    pay.status = "paid"; pay.paidDate = new Date("2026-12-02T00:00:00Z");
    expect(rowsFromPayments([pay] as never, { type: "association", id: "a1" })).toHaveLength(1);
    expect(rowsFromPayments([pay] as never, { type: "club", id: "c1" })).toHaveLength(0);
  });
  it("exports a pick list and supplier totals", async () => {
    const prod = await setup();
    await placeOrder(r("x", "POST", { lines: [{ productId: prod.productId, variantId: prod.variants[0].variantId, qty: 2 }], contact: guest }), p());
    const csv = await (await listOrders(r("x?format=csv"), p())).text();
    expect(csv.split("\n")[0]).toContain("Order,Status,Name");
    expect(csv).toContain("Gus,gus@x.com");
    expect((await (await listOrders(r("x?format=totals"), p())).json()).totals).toEqual([{ product: "Shirt", option: "M", qty: 2 }]);
  });
});
