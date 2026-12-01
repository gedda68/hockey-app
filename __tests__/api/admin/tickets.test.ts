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
vi.mock("@/lib/auth/middleware", () => ({ requireAnyPermission: async () => ({ user: { userId: "u-t" } }), requireResourceAccess: async () => ({ user: {} }) }));

import { POST as addProduct } from "@/app/api/admin/shop/[scopeType]/[scopeId]/products/route";
import { POST as placeOrder } from "@/app/api/public/shop/[scopeType]/[scopeId]/orders/route";
import { POST as quote } from "@/app/api/public/shop/[scopeType]/[scopeId]/quote/route";
import { GET as getTicket } from "@/app/api/public/tickets/[code]/route";
import { GET as getQr } from "@/app/api/public/tickets/[code]/qr/route";
import { GET as getWallet } from "@/app/api/public/tickets/[code]/wallet/[kind]/route";
import { GET as listTickets, POST as checkIn } from "@/app/api/admin/shop/[scopeType]/[scopeId]/tickets/route";
import { PATCH as patchOrder } from "@/app/api/admin/shop/[scopeType]/[scopeId]/orders/route";
import { GET as getRates, PUT as putRates } from "@/app/api/admin/shop/[scopeType]/[scopeId]/postage/route";
import { POST as uploadImage } from "@/app/api/admin/shop/[scopeType]/[scopeId]/images/route";
import { GET as serveImage } from "@/app/api/public/shop-images/[imageId]/route";

const ps = (type = "club", id = "c1") => ({ params: Promise.resolve({ scopeType: type, scopeId: id }) });
const r = (path: string, method = "GET", body?: unknown) => new NextRequest(`http://x/api/${path}`, { method, body: body ? JSON.stringify(body) : undefined });
const guest = { name: "Gus", email: "gus@x.com" };
const dinner = { kind: "event", name: "Club dinner", eventDate: "2026-12-20T09:00:00Z", eventPlace: "Clubhouse", variants: [{ label: "Adult", limit: 10 }, { label: "Child", limit: null }], tiers: [{ label: "Adult", price: 60, variantIds: [] }, { label: "Under 13", price: 25, maxAge: 12 }] };
// 1x1 transparent PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

async function event() {
  // the second tier only applies to the Child option
  const base = await (await addProduct(r("x", "POST", dinner), ps())).json();
  const v = base.product.variants as { variantId: string; label: string }[];
  const body = { ...dinner, variants: v, tiers: [{ label: "Adult", price: 60, variantIds: [v[0].variantId] }, { label: "Under 13", price: 25, maxAge: 12, variantIds: [v[1].variantId] }] };
  const { PUT } = await import("@/app/api/admin/shop/[scopeType]/[scopeId]/products/route");
  await PUT(r(`x?productId=${base.product.productId}`, "PUT", body), ps());
  return { productId: base.product.productId as string, adult: v[0].variantId, child: v[1].variantId };
}

beforeEach(() => {
  session = null;
  current = fakeDb({ clubs: [{ id: "c1", name: "Northside HC" }], associations: [], members: [], payments: [], payment_settings: [], shop_products: [], shop_stock: [], shop_orders: [], shop_tickets: [], shop_rates: [], shop_images: [] });
});

describe("event tickets", () => {
  it("issues one ticket per place with a QR code the door can scan", async () => {
    const e = await event();
    const res = await placeOrder(r("x", "POST", { lines: [{ productId: e.productId, variantId: e.adult, qty: 2 }, { productId: e.productId, variantId: e.child, qty: 1, dob: "2018-05-01" }], contact: guest }), ps());
    expect(res.status).toBe(201);
    const { order } = await res.json();
    expect(order.tickets).toHaveLength(3);
    expect(current.data.shop_tickets).toHaveLength(3);
    const tk = current.data.shop_tickets!;
    expect(tk[2]).toMatchObject({ variantLabel: "Child", tierLabel: "Under 13", ageBased: true, age: 8, dob: "2018-05-01", holder: "Gus", orgName: "Northside HC", status: "valid" });
    const code = tk[0]!.code as string;
    const info = await (await getTicket(r("x"), { params: Promise.resolve({ code }) })).json();
    expect(info.ticket).toMatchObject({ eventName: "Club dinner", holder: "Gus", status: "valid", paid: false, orderStatus: "awaiting_payment" });
    expect(info.wallets).toEqual({ apple: false, google: false, samsung: false });
    const qr = await getQr(r("x"), { params: Promise.resolve({ code }) });
    expect(qr.headers.get("content-type")).toBe("image/svg+xml");
    expect(await qr.text()).toContain("<svg");
    expect((await getQr(r("x"), { params: Promise.resolve({ code: "x".repeat(22) }) })).status).toBe(404);
  });
  it("says a wallet isn't set up rather than failing", async () => {
    const e = await event();
    await placeOrder(r("x", "POST", { lines: [{ productId: e.productId, variantId: e.adult, qty: 1 }], contact: guest }), ps());
    const code = current.data.shop_tickets![0]!.code as string;
    for (const kind of ["apple", "google", "samsung"]) expect((await getWallet(r("x"), { params: Promise.resolve({ code, kind }) })).status).toBe(501);
    expect((await getWallet(r("x"), { params: Promise.resolve({ code, kind: "windows" }) })).status).toBe(404);
  });
  it("checks people in once, flags unpaid and age-checked tickets, and lets staff undo", async () => {
    const e = await event();
    await placeOrder(r("x", "POST", { lines: [{ productId: e.productId, variantId: e.child, qty: 1, dob: "2018-05-01" }, { productId: e.productId, variantId: e.adult, qty: 1 }], contact: guest }), ps());
    const [kid, adult] = current.data.shop_tickets! as { code: string }[];
    const scan = async (code: string, action?: string) => (await checkIn(r("x", "POST", { code: `https://club.example/ticket/${code}`, action }), ps())).json();
    expect(await scan(kid.code)).toMatchObject({ result: "ok", unpaid: true, checkAge: true, age: 8 });
    expect(await scan(kid.code)).toMatchObject({ result: "already" });
    expect(await scan(kid.code, "undo")).toMatchObject({ result: "undone" });
    expect(await scan(kid.code)).toMatchObject({ result: "ok" });
    current.data.shop_orders![0]!.status = "paid";
    expect(await scan(adult.code)).toMatchObject({ result: "ok", unpaid: false, checkAge: false });
    expect((await (await listTickets(r("x"), ps())).json()).counts).toEqual({ total: 2, in: 2 });
    expect((await checkIn(r("x", "POST", { code: "nonsense" }), ps())).status).toBe(404);
    expect((await checkIn(r("x", "POST", { code: kid.code }), ps("club", "other"))).status).toBe(404);
  });
  it("voids tickets when an order is cancelled or refunded", async () => {
    const e = await event();
    const mk = async () => (await (await placeOrder(r("x", "POST", { lines: [{ productId: e.productId, variantId: e.adult, qty: 1 }], contact: guest }), ps())).json()).order.orderId as string;
    const a = await mk();
    await patchOrder(r("x", "PATCH", { orderId: a, action: "cancelled" }), ps());
    expect(current.data.shop_tickets![0]).toMatchObject({ status: "void" });
    const code = current.data.shop_tickets![0]!.code as string;
    expect((await (await checkIn(r("x", "POST", { code }), ps())).json()).result).toBe("void");
    expect((await getWallet(r("x"), { params: Promise.resolve({ code, kind: "google" }) })).status).toBe(404);
  });
  it("needs a date of birth for an age-based price", async () => {
    const e = await event();
    const res = await placeOrder(r("x", "POST", { lines: [{ productId: e.productId, variantId: e.child, qty: 1 }], contact: guest }), ps());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/date of birth/);
    expect(current.data.shop_stock!.find((s) => s.variantId === e.adult)!.remaining).toBe(10);
  });
});

describe("postage", () => {
  const merch = { kind: "merch", name: "Hoodie", variants: [{ label: "L", limit: 5 }], tiers: [{ label: "Price", price: 80 }], shipping: true, shippingFee: 9.9, weightGrams: 700 };
  const addr = { name: "Gus", line1: "1 St", suburb: "Sydney", state: "NSW", postcode: "2000" };
  const rates = { zones: [{ label: "QLD", states: "QLD", bands: [{ upToGrams: 1000, price: 9 }, { upToGrams: 5000, price: 15 }] }, { label: "Elsewhere", states: "", bands: [{ upToGrams: 1000, price: 14 }, { upToGrams: 2000, price: 20 }] }] };
  async function hoodie() { const p = (await (await addProduct(r("x", "POST", merch), ps())).json()).product; return { productId: p.productId as string, variantId: p.variants[0].variantId as string }; }

  it("saves rates and prices an order by weight and state", async () => {
    const h = await hoodie();
    expect((await putRates(r("x", "PUT", rates), ps())).status).toBe(200);
    expect((await (await getRates(r("x"), ps())).json()).zones).toHaveLength(2);
    const q = await (await quote(r("x", "POST", { lines: [{ productId: h.productId, qty: 2 }], address: { state: "NSW", postcode: "2000" } }), ps())).json();
    expect(q.shippingCents).toBe(2000); // 1400 g, other states, 2000 g band
    const o = await (await placeOrder(r("x", "POST", { lines: [{ ...h, qty: 1 }], contact: guest, fulfilment: "ship", address: addr }), ps())).json();
    expect(o.order.totalCents).toBe(8000 + 1400);
  });
  it("uses the flat fee when no rates are set, and refuses a parcel that is too heavy", async () => {
    const h = await hoodie();
    expect((await (await quote(r("x", "POST", { lines: [{ productId: h.productId, qty: 1 }], address: { state: "QLD", postcode: "4000" } }), ps())).json()).shippingCents).toBe(990);
    await putRates(r("x", "PUT", rates), ps());
    const heavy = await quote(r("x", "POST", { lines: [{ productId: h.productId, qty: 4 }], address: { state: "NSW", postcode: "2000" } }), ps());
    expect(heavy.status).toBe(400);
    expect((await placeOrder(r("x", "POST", { lines: [{ ...h, qty: 4 }], contact: guest, fulfilment: "ship", address: addr }), ps())).status).toBe(400);
    expect((await quote(r("x", "POST", { lines: [], address: { state: "NSW", postcode: "20" } }), ps())).status).toBe(400);
  });
  it("rejects bad rates", async () => { expect((await putRates(r("x", "PUT", { zones: [{ label: "x", bands: [] }] }), ps())).status).toBe(400); });
});

describe("product photos", () => {
  const upload = (bytes: Buffer, name = "p.png", type = "image/png") => { const fd = new FormData(); fd.append("file", new File([new Uint8Array(bytes)], name, { type })); return new NextRequest("http://x/api/x", { method: "POST", body: fd }); };
  it("stores a photo, attaches it to a product and serves it", async () => {
    const up = await uploadImage(upload(PNG), ps());
    expect(up.status).toBe(201);
    const { imageId, url } = await up.json();
    expect(url).toBe(`/api/public/shop-images/${imageId}`);
    const p = (await (await addProduct(r("x", "POST", { kind: "merch", name: "Cap", tiers: [{ label: "P", price: 20 }], images: [{ imageId, alt: "A cap" }, { imageId: "img-notmine1234", alt: "x" }] }), ps())).json()).product;
    expect(p.images).toEqual([{ imageId, alt: "A cap" }]); // a photo from elsewhere is dropped
    const img = await serveImage(r("x"), { params: Promise.resolve({ imageId }) });
    expect(img.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await img.arrayBuffer()).equals(PNG)).toBe(true);
    expect((await serveImage(r("x"), { params: Promise.resolve({ imageId: "img-missing12345" }) })).status).toBe(404);
  });
  it("only accepts real, small images", async () => {
    expect((await uploadImage(upload(Buffer.from("<script>alert(1)</script>"), "x.png"), ps())).status).toBe(400);
    expect((await uploadImage(upload(Buffer.alloc(3 * 1024 * 1024 + 1, 1)), ps())).status).toBe(400);
    expect((await uploadImage(r("x", "POST", {}), ps())).status).toBe(400);
  });
});
