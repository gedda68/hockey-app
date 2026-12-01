import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeDb } from "../helpers/fakeDb";

let current: ReturnType<typeof fakeDb>;
let session: Record<string, unknown> | null = null;
const { stripeCreate, stripeRefund, ppCreate, ppCapture, ppRefund } = vi.hoisted(() => ({
  stripeCreate: vi.fn<(arg: unknown) => Promise<{ id: string; url: string }>>(async () => ({ id: "cs_1", url: "https://checkout.stripe.test/cs_1" })),
  stripeRefund: vi.fn<(arg: unknown, opts?: unknown) => Promise<{ id: string }>>(async () => ({ id: "re_1" })),
  ppCreate: vi.fn<(arg: unknown) => Promise<{ id: string; approveUrl: string }>>(async () => ({ id: "PP-ORDER-1", approveUrl: "https://paypal.test/approve" })),
  ppCapture: vi.fn<(id: string) => Promise<{ status: string; captureId: string; amountCents: number }>>(async () => ({ status: "COMPLETED", captureId: "CAP-1", amountCents: 4400 })),
  ppRefund: vi.fn<(captureId: string, cents: number, key: string) => Promise<{ id: string; status: string }>>(async () => ({ id: "RF-1", status: "COMPLETED" })),
}));

vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => current.db, default: Promise.resolve({ db: () => current.db }) }));
vi.mock("@/lib/access/enforce", () => ({ areaGuard: async () => null }));
vi.mock("@/lib/audit/auditedRoute", () => ({ auditedRoute: (h: unknown) => h }));
vi.mock("@/lib/rateLimit", () => ({ rateLimitResponse: () => null }));
vi.mock("@/lib/email/client", () => ({ sendEmail: async () => ({ success: true }) }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => session }));
vi.mock("@/lib/auth/middleware", () => ({ requireAnyPermission: async () => ({ user: { userId: "u-t" } }), requireResourceAccess: async () => ({ user: {} }) }));
vi.mock("@/lib/stripe/server", () => ({ isStripeConfigured: () => true, getStripe: () => ({ checkout: { sessions: { create: stripeCreate } }, refunds: { create: stripeRefund } }) }));
vi.mock("@/lib/payments/paypal", () => ({ isPayPalConfigured: () => true, createOrder: ppCreate, captureOrder: ppCapture, refundCapture: ppRefund }));

import { POST as memberCheckout, GET as memberMethods } from "@/app/api/member/payments/checkout/route";
import { GET as orderInfo } from "@/app/api/public/shop-orders/[orderId]/route";
import { POST as orderPay } from "@/app/api/public/shop-orders/[orderId]/pay/route";
import { GET as paypalReturn } from "@/app/api/payments/paypal/return/route";
import { GET as adminPayments, POST as adminAct } from "@/app/api/admin/finance/[scopeType]/[scopeId]/payments/route";
import { GET as getSettings, PUT as putSettings } from "@/app/api/admin/finance/[scopeType]/[scopeId]/payment-settings/route";
import { POST as placeOrder } from "@/app/api/public/shop/[scopeType]/[scopeId]/orders/route";
import { PATCH as patchOrder } from "@/app/api/admin/shop/[scopeType]/[scopeId]/orders/route";
import { finishStripeAttempt, settlePayments } from "@/lib/payments/server";
import { rowsFromPayments } from "@/lib/finance/books";

const ps = (type = "club", id = "c1") => ({ params: Promise.resolve({ scopeType: type, scopeId: id }) });
const req = (path: string, method = "GET", body?: unknown) => new NextRequest(`http://x/${path}`, { method, body: body ? JSON.stringify(body) : undefined });
const settings = { scopeType: "club", scopeId: "c1", payid: { id: "pay@club.org", name: "Club" }, transfer: { accountName: "Club", bsb: "123-456", accountNumber: "12345678" }, cash: { note: "" } };
const pending = (id: string, amount = 44, extra = {}) => ({ paymentId: id, memberId: "m1", clubId: "c1", amount, status: "pending", description: "Club fee", lineItems: [{ type: "club", name: "Club fee", amount, gstIncluded: true }], ...extra });

beforeEach(() => {
  vi.stubEnv("PAYMENT_GATEWAY_MODE", "stripe");
  session = { memberId: "m1", clubId: "c1" };
  [stripeCreate, stripeRefund, ppCreate, ppCapture, ppRefund].forEach((m) => m.mockClear());
  current = fakeDb({ payments: [pending("P1"), pending("P2", 10), { ...pending("OTHER"), memberId: "m2" }], payment_settings: [settings], payment_attempts: [], shop_products: [], shop_stock: [], shop_orders: [] });
});
afterEach(() => vi.unstubAllEnvs());

describe("member checkout", () => {
  it("lists every open way to pay", async () => {
    const j = await (await memberMethods(req("x?ids=P1"))).json();
    expect(j.methods.map((m: { id: string }) => m.id)).toEqual(["stripe", "paypal", "payid", "transfer", "cash"]);
  });
  it("sends a card payer to Stripe and records the attempt, settling only when Stripe confirms", async () => {
    const r = await (await memberCheckout(req("x", "POST", { paymentIds: ["P1", "P2"], method: "stripe" }))).json();
    expect(r).toEqual({ kind: "redirect", url: "https://checkout.stripe.test/cs_1" });
    expect(stripeCreate.mock.calls[0][0]).toMatchObject({ mode: "payment", line_items: [{ price_data: { unit_amount: 5400 } }] });
    const attempt = current.data.payment_attempts[0]!;
    expect(current.data.payments[0]!.status).toBe("pending");
    await finishStripeAttempt(current.db, attempt.attemptId, 5400, "pi_1", "cs_1");
    expect(current.data.payments!.slice(0, 2).map((p) => [p.status, p.paymentMethod, p.stripePaymentIntentId])).toEqual([["paid", "stripe", "pi_1"], ["paid", "stripe", "pi_1"]]);
    await finishStripeAttempt(current.db, attempt.attemptId, 5400, "pi_1", "cs_1"); // a repeated webhook does nothing
    expect(current.data.payment_attempts[0]!.status).toBe("paid");
  });
  it("refuses a Stripe confirmation for the wrong amount", async () => {
    await memberCheckout(req("x", "POST", { paymentIds: ["P1"], method: "stripe" }));
    await finishStripeAttempt(current.db, current.data.payment_attempts[0]!.attemptId, 1, "pi_x", "cs_1");
    expect(current.data.payments[0]!.status).toBe("pending");
  });
  it("sends a PayPal payer to PayPal and captures on return", async () => {
    const r = await (await memberCheckout(req("x", "POST", { paymentIds: ["P1"], method: "paypal" }))).json();
    expect(r.url).toBe("https://paypal.test/approve");
    const attempt = current.data.payment_attempts[0]!;
    const back = await paypalReturn(req(`api/payments/paypal/return?attempt=${attempt.attemptId}`));
    expect(back.status).toBe(307);
    expect(back.headers.get("location")).toContain("/admin/my-fees?paid=1");
    expect(current.data.payments[0]!).toMatchObject({ status: "paid", paymentMethod: "paypal", paypalCaptureId: "CAP-1" });
  });
  it("only sends a payer back to a page on this site", async () => {
    current.data.payment_attempts.push({ attemptId: "A", method: "paypal", paymentIds: ["P1"], providerRef: "X", returnPath: "//evil.example", status: "started" });
    expect((await paypalReturn(req("api/payments/paypal/return?attempt=A"))).headers.get("location")).toMatch(/^http:\/\/x\/\?/);
  });
  it("gives PayID, transfer and cash instructions and leaves the payment open", async () => {
    const r = await (await memberCheckout(req("x", "POST", { paymentIds: ["P1"], method: "transfer" }))).json();
    expect(r.kind).toBe("manual");
    expect(r.instructions.join(" ")).toContain("BSB 123-456");
    expect(current.data.payments[0]!).toMatchObject({ status: "pending", manualMethod: "transfer", manualReference: r.reference });
  });
  it("won't take payment for someone else's payment or an unavailable method", async () => {
    expect((await memberCheckout(req("x", "POST", { paymentIds: ["OTHER"], method: "stripe" }))).status).toBe(404);
    current.data.payment_settings.length = 0;
    expect((await memberCheckout(req("x", "POST", { paymentIds: ["P1"], method: "cash" }))).status).toBe(400);
    session = null;
    expect((await memberCheckout(req("x", "POST", { paymentIds: ["P1"], method: "stripe" }))).status).toBe(401);
  });
  it("pays instantly with the pretend card when simulating", async () => {
    vi.stubEnv("PAYMENT_GATEWAY_MODE", "simulate");
    expect(await (await memberCheckout(req("x", "POST", { paymentIds: ["P1"], method: "stripe" }))).json()).toEqual({ kind: "paid" });
    expect(current.data.payments[0]!).toMatchObject({ status: "paid", paymentMethod: "simulated" });
    expect(stripeCreate).not.toHaveBeenCalled();
  });
});

describe("settlePayments", () => {
  it("is safe to run twice", async () => {
    expect(await settlePayments(current.db, ["P1"], { method: "x" })).toEqual({ ok: true, settled: 1 });
    expect(await settlePayments(current.db, ["P1"], { method: "x" })).toEqual({ ok: true, settled: 0 });
  });
});

describe("a guest paying for a shop order", () => {
  async function guestOrder() {
    session = null;
    const prod = (await (await (await import("@/app/api/admin/shop/[scopeType]/[scopeId]/products/route")).POST(req("x", "POST", { kind: "merch", name: "Shirt", variants: [{ label: "M", limit: 3 }], tiers: [{ label: "Price", price: 44 }] }), ps())).json()).product;
    const o = (await (await placeOrder(req("x", "POST", { lines: [{ productId: prod.productId, variantId: prod.variants[0].variantId, qty: 1 }], contact: { name: "Gus", email: "g@x.com" } }), ps())).json()).order;
    return { o, token: new URL(o.payUrl).searchParams.get("t")! };
  }
  it("needs the token from the email", async () => {
    const { o, token } = await guestOrder();
    const id = { params: Promise.resolve({ orderId: o.orderId }) };
    expect((await orderInfo(req(`x?t=nope`), id)).status).toBe(404);
    expect((await orderInfo(req(`x`), id)).status).toBe(404);
    const j = await (await orderInfo(req(`x?t=${token}`), id)).json();
    expect(j.methods.map((m: { id: string }) => m.id)).toContain("paypal");
    expect((await orderPay(req("x", "POST", { t: "bad", method: "cash" }), id)).status).toBe(404);
  });
  it("pays by PayPal and the order becomes paid", async () => {
    const { o, token } = await guestOrder();
    const id = { params: Promise.resolve({ orderId: o.orderId }) };
    const r = await (await orderPay(req("x", "POST", { t: token, method: "paypal" }), id)).json();
    expect(r.kind).toBe("redirect");
    const back = await paypalReturn(req(`api/payments/paypal/return?attempt=${current.data.payment_attempts[0]!.attemptId}`));
    expect(back.headers.get("location")).toContain(`/shop-order/${o.orderId}`);
    expect(current.data.shop_orders[0]!).toMatchObject({ status: "paid", paidMethod: "paypal" });
  });
  it("refunds a paid card order through Stripe, puts the stock back and shows the refund in the books", async () => {
    const { o } = await guestOrder();
    const pay = current.data.payments.find((p) => p.orderId === o.orderId)!;
    pay.status = "paid"; pay.paidDate = new Date("2026-03-01T00:00:00Z"); pay.stripePaymentIntentId = "pi_9";
    current.data.shop_orders[0]!.status = "paid";
    expect(current.data.shop_stock[0]!.remaining).toBe(2);
    const res = await patchOrder(req("x", "PATCH", { orderId: o.orderId, action: "refunded" }), ps());
    expect(res.status).toBe(200);
    expect(stripeRefund.mock.calls[0][0]).toMatchObject({ payment_intent: "pi_9", amount: 4400 });
    expect(pay).toMatchObject({ status: "refunded", refundAmountCents: 4400 });
    expect(current.data.shop_orders[0]!.status).toBe("refunded");
    expect(current.data.shop_stock[0]!.remaining).toBe(3);
    pay.refundedAt = new Date("2026-04-02T00:00:00Z");
    const rows = rowsFromPayments([pay] as never, { type: "club", id: "c1" });
    expect(rows.map((r) => [r.date, r.grossCents, r.gstCents])).toEqual([["2026-03-01", 4400, 400], ["2026-04-02", -4400, -400]]);
  });
});

describe("treasurer: confirming and refunding", () => {
  it("lists payments waiting for money, confirms them, and refunds manual payments by recording them", async () => {
    await memberCheckout(req("x", "POST", { paymentIds: ["P1"], method: "payid" }));
    const l = await (await adminPayments(req("x"), ps())).json();
    expect(l.waiting.map((p: { paymentId: string }) => p.paymentId)).toEqual(["P1"]);
    expect((await adminAct(req("x", "POST", { paymentId: "P1", action: "paid" }), ps())).status).toBe(200);
    expect(current.data.payments[0]!).toMatchObject({ status: "paid", paymentMethod: "payid" });
    const part = await (await adminAct(req("x", "POST", { paymentId: "P1", action: "refund", amountCents: 1000, reason: "Left" }), ps())).json();
    expect(part).toMatchObject({ refundedCents: 1000, totalRefundedCents: 1000, viaProvider: false });
    expect(current.data.payments[0]!.status).toBe("partially_refunded");
    expect((await adminAct(req("x", "POST", { paymentId: "P1", action: "refund", amountCents: 99999 }), ps())).status).toBe(400);
    expect((await adminAct(req("x", "POST", { paymentId: "P1", action: "refund" }), ps())).status).toBe(200);
    expect(current.data.payments[0]!.status).toBe("refunded");
    expect(stripeRefund).not.toHaveBeenCalled();
  });
  it("refunds PayPal money through PayPal", async () => {
    Object.assign(current.data.payments[0]!, { status: "paid", paypalCaptureId: "CAP-7" });
    await adminAct(req("x", "POST", { paymentId: "P1", action: "refund" }), ps());
    expect(ppRefund.mock.calls[0].slice(0, 2)).toEqual(["CAP-7", 4400]);
  });
  it("leaves the payment alone when the provider refuses", async () => {
    stripeRefund.mockRejectedValueOnce(new Error("card closed"));
    Object.assign(current.data.payments[0]!, { status: "paid", stripePaymentIntentId: "pi_1" });
    const r = await adminAct(req("x", "POST", { paymentId: "P1", action: "refund" }), ps());
    expect(r.status).toBe(502);
    expect(current.data.payments[0]!.status).toBe("paid");
  });
  it("won't touch another organisation's payment", async () => {
    expect((await adminAct(req("x", "POST", { paymentId: "P1", action: "paid" }), ps("club", "other"))).status).toBe(404);
  });
  it("saves and reports the ways to pay", async () => {
    current.data.payment_settings.length = 0;
    const r = await (await putSettings(req("x", "PUT", { payid: { id: "pay@club.org", name: "Club" }, cash: { enabled: true, note: "At training" } }), ps())).json();
    expect(r.open).toEqual(["stripe", "paypal", "payid", "cash"]);
    expect((await (await getSettings(req("x"), ps())).json()).settings.cash.note).toBe("At training");
    expect((await putSettings(req("x", "PUT", { transfer: { accountName: "A", bsb: "1", accountNumber: "2" } }), ps())).status).toBe(400);
  });
});
