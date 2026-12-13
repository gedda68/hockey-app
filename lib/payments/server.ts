// lib/payments/server.ts — taking payment for records in the `payments` collection (fees, shop orders, anything that
// becomes a payment), by card, PayPal, PayID, bank transfer or cash; and refunding them.
import type { Db } from "mongodb";
import { getPaymentGatewayMode } from "@/lib/payments/paymentGateway";
import { availableMethods, manualInstructions, paymentReference, refundAmount, type Method, type PaymentSettings } from "@/lib/payments/methods";
import { captureOrder, createOrder, isPayPalConfigured, refundCapture } from "@/lib/payments/paypal";
import { getStripe, isStripeConfigured } from "@/lib/stripe/server";
import { refundShopOrders, settleShopOrders } from "@/lib/shop/server";
import { applyCredits } from "@/lib/finance/creditNotes";
import { completePoolOnPayment } from "@/lib/pool/service";
import { completeSecondClubOnPayment } from "@/lib/transfers/secondClub";

export const ATTEMPTS = "payment_attempts", SETTINGS = "payment_settings";
type Doc = Record<string, unknown>;
const cents = (d: Doc) => Math.round(Number(d.amount ?? 0) * 100);

export async function settingsFor(db: Db, payments: Doc[]): Promise<PaymentSettings> {
  const club = payments.map((p) => p.clubId).find((c): c is string => typeof c === "string");
  const assoc = payments.map((p) => p.owningAssociationId).find((c): c is string => typeof c === "string");
  for (const [scopeType, scopeId] of [["club", club], ["association", assoc]] as const) {
    if (!scopeId) continue;
    const d = await db.collection(SETTINGS).findOne({ scopeType, scopeId });
    if (d) return { ...(d.stripe ? { stripe: d.stripe } : {}), ...(d.paypal ? { paypal: d.paypal } : {}), ...(d.other ? { other: d.other } : {}), ...(d.payid ? { payid: d.payid } : {}), ...(d.transfer ? { transfer: d.transfer } : {}), ...(d.cash ? { cash: d.cash } : {}) } as PaymentSettings;
  }
  return {};
}
export const methodsFor = (settings: PaymentSettings): Method[] => availableMethods(getPaymentGatewayMode(), { stripe: isStripeConfigured(), paypal: isPayPalConfigured() }, settings);

/** Marks pending payments paid once the provider (or the simulator) has confirmed the money. Safe to run twice. */
export async function settlePayments(db: Db, paymentIds: string[], d: { method: string; transactionId?: string; stripePaymentIntentId?: string; paypalCaptureId?: string; paypalOrderId?: string; amountCents?: number }): Promise<{ ok: true; settled: number } | { ok: false; error: string }> {
  const pending = (await db.collection("payments").find({ paymentId: { $in: paymentIds }, status: "pending" }).toArray()) as Doc[];
  if (!pending.length) return { ok: true, settled: 0 };
  const expected = pending.reduce((s, p) => s + cents(p), 0);
  if (d.amountCents !== undefined && d.amountCents !== expected) return { ok: false, error: `Paid ${d.amountCents} but expected ${expected}` };
  const now = new Date();
  await db.collection("payments").updateMany({ paymentId: { $in: pending.map((p) => String(p.paymentId)) }, status: "pending" }, { $set: { status: "paid", paidDate: now, paymentMethod: d.method, ...(d.transactionId ? { transactionId: d.transactionId } : {}), ...(d.stripePaymentIntentId ? { stripePaymentIntentId: d.stripePaymentIntentId } : {}), ...(d.paypalCaptureId ? { paypalCaptureId: d.paypalCaptureId } : {}), ...(d.paypalOrderId ? { paypalOrderId: d.paypalOrderId } : {}), updatedAt: now } });
  await settleShopOrders(db, pending.map((p) => String(p.paymentId)), d.method);
  await completeSecondClubOnPayment(db, pending.filter((p) => p.kind === "release-fee").map((p) => String(p.paymentId))).catch((e) => console.error("second club activation failed:", e));
  await completePoolOnPayment(db, pending.filter((p) => p.kind === "pool-release-fee").map((p) => String(p.paymentId))).catch((e) => console.error("player pool activation failed:", e));
  return { ok: true, settled: pending.length };
}

export type Started = { kind: "redirect"; url: string } | { kind: "paid" } | { kind: "manual"; method: Method; reference: string; instructions: string[] };

/** Begins paying for these pending payments with the chosen method. Callers have already checked the payer may pay them. */
export async function startCheckout(db: Db, o: { payments: Doc[]; method: Method; origin: string; returnPath: string; payerEmail?: string }): Promise<Started | { error: string; status: number }> {
  let pending = o.payments.filter((p) => p.status === "pending");
  if (!pending.length) return { error: "Nothing to pay.", status: 409 };
  // Credit notes come off first. Anything they cover completely is paid by the credit.
  if (await applyCredits(db, pending) > 0) {
    const covered = pending.filter((p) => cents(p) <= 0);
    if (covered.length) await settlePayments(db, covered.map((p) => String(p.paymentId)), { method: "credit", transactionId: `CREDIT-${Date.now().toString(36).toUpperCase()}` });
    pending = pending.filter((p) => cents(p) > 0);
    if (!pending.length) return { kind: "paid" };
  }
  const settings = await settingsFor(db, pending);
  if (!methodsFor(settings).includes(o.method)) return { error: "That way of paying isn't available here.", status: 400 };
  const ids = pending.map((p) => String(p.paymentId));
  const total = pending.reduce((s, p) => s + cents(p), 0);
  if (total <= 0) return { error: "Nothing to pay.", status: 409 };
  const first = String(pending[0].description ?? "Payment");
  const desc = pending.length > 1 ? `${first} and ${pending.length - 1} more` : first;
  const sep = o.returnPath.includes("?") ? "&" : "?";

  if (o.method === "stripe" && getPaymentGatewayMode() === "simulate") {
    const r = await settlePayments(db, ids, { method: "simulated", transactionId: `SIM-${Date.now().toString(36).toUpperCase()}`, amountCents: total });
    return r.ok ? { kind: "paid" } : { error: r.error, status: 409 };
  }
  if (o.method === "stripe" || o.method === "paypal") {
    const attemptId = `ATT-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const returnUrl = `${o.origin}${o.returnPath}${sep}paid=1`, cancelUrl = `${o.origin}${o.returnPath}${sep}cancelled=1`;
    if (o.method === "stripe") {
      const dest = settings.stripe?.accountId;
      const session = await getStripe().checkout.sessions.create({ mode: "payment", currency: "aud", ...(dest ? { payment_intent_data: { transfer_data: { destination: dest } } } : {}), line_items: [{ quantity: 1, price_data: { currency: "aud", unit_amount: total, product_data: { name: desc.slice(0, 120) } } }], metadata: { kind: "payments", attemptId }, ...(o.payerEmail ? { customer_email: o.payerEmail } : {}), success_url: returnUrl, cancel_url: cancelUrl });
      await db.collection(ATTEMPTS).insertOne({ attemptId, method: "stripe", paymentIds: ids, totalCents: total, providerRef: session.id, ...(dest ? { stripeAccountId: dest } : {}), status: "started", createdAt: new Date() });
      if (!session.url) return { error: "Stripe didn't return a payment page.", status: 502 };
      return { kind: "redirect", url: session.url };
    }
    const pp = await createOrder({ attemptId, totalCents: total, description: desc, returnUrl: `${o.origin}/api/payments/paypal/return?attempt=${attemptId}`, cancelUrl, payeeEmail: settings.paypal?.email });
    await db.collection(ATTEMPTS).insertOne({ attemptId, method: "paypal", paymentIds: ids, totalCents: total, providerRef: pp.id, returnPath: o.returnPath, ...(settings.paypal?.email ? { payeeEmail: settings.paypal.email } : {}), status: "started", createdAt: new Date() });
    return { kind: "redirect", url: pp.approveUrl };
  }
  // PayID, bank transfer, cash: the payer is told how, and the treasurer marks it paid when the money arrives.
  const reference = paymentReference(ids[0]);
  await db.collection("payments").updateMany({ paymentId: { $in: ids } }, { $set: { manualMethod: o.method, manualReference: reference, updatedAt: new Date() } });
  return { kind: "manual", method: o.method, reference, instructions: manualInstructions(o.method, settings, reference, total) };
}

/** The payer came back from PayPal: take the money and mark everything paid. */
export async function finishPayPal(db: Db, attemptId: string): Promise<{ ok: true; returnPath: string } | { ok: false; error: string }> {
  const a = await db.collection(ATTEMPTS).findOne({ attemptId, method: "paypal" });
  if (!a) return { ok: false, error: "Payment not found." };
  const returnPath = String(a.returnPath ?? "/");
  if (a.status === "paid") return { ok: true, returnPath };
  const cap = await captureOrder(String(a.providerRef));
  if (cap.status !== "COMPLETED") return { ok: false, error: "PayPal hasn't completed this payment." };
  const r = await settlePayments(db, a.paymentIds as string[], { method: "paypal", transactionId: cap.captureId, paypalCaptureId: cap.captureId, paypalOrderId: String(a.providerRef), amountCents: cap.amountCents });
  if (!r.ok) return { ok: false, error: r.error };
  await db.collection(ATTEMPTS).updateOne({ attemptId }, { $set: { status: "paid", paidAt: new Date() } });
  return { ok: true, returnPath };
}

/** Stripe says a checkout for our attempt is paid. */
export async function finishStripeAttempt(db: Db, attemptId: string, amountCents: number | null, paymentIntentId: string | null, sessionId: string): Promise<void> {
  const a = await db.collection(ATTEMPTS).findOne({ attemptId, method: "stripe" });
  if (!a || a.status === "paid") return;
  const r = await settlePayments(db, a.paymentIds as string[], { method: "stripe", transactionId: paymentIntentId ?? sessionId, ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}), ...(amountCents !== null ? { amountCents } : {}) });
  if (r.ok) await db.collection(ATTEMPTS).updateOne({ attemptId }, { $set: { status: "paid", paidAt: new Date() } });
  else console.error("[stripe] attempt amount mismatch:", attemptId, r.error);
}

/**
 * Refund (all or part of) a paid payment. Card and PayPal money goes back through the provider; for cash, transfers and
 * PayIDs the staff member pays the person back themselves and this records that they did.
 */
export async function refundPayment(db: Db, paymentId: string, o: { requestedCents?: number; reason?: string; by: string }): Promise<{ ok: true; refundedCents: number; totalRefundedCents: number; viaProvider: boolean } | { ok: false; error: string; status: number }> {
  const p = (await db.collection("payments").findOne({ paymentId })) as Doc | null;
  if (!p) return { ok: false, error: "Payment not found.", status: 404 };
  if (p.status !== "paid" && p.status !== "partially_refunded") return { ok: false, error: "Only a paid payment can be refunded.", status: 409 };
  const total = cents(p), already = Math.round(Number(p.refundAmountCents ?? 0));
  const amt = refundAmount({ totalCents: total, alreadyRefundedCents: already, requestedCents: o.requestedCents });
  if (!amt.ok) return { ok: false, error: amt.error, status: 400 };
  let viaProvider = false;
  const key = `refund-${paymentId}-${already + amt.value}`;
  try {
    if (typeof p.stripePaymentIntentId === "string") {
      // A card payment made to the organisation's own Stripe account is taken back from that account too.
      const toOrg = await db.collection(ATTEMPTS).findOne({ paymentIds: paymentId, stripeAccountId: { $exists: true } }, { projection: { _id: 1 } });
      await getStripe().refunds.create({ payment_intent: p.stripePaymentIntentId, amount: amt.value, metadata: { paymentId }, ...(toOrg ? { reverse_transfer: true } : {}) }, { idempotencyKey: key });
      viaProvider = true;
    }
    else if (typeof p.paypalCaptureId === "string") { await refundCapture(p.paypalCaptureId, amt.value, key); viaProvider = true; }
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "The provider refused the refund.", status: 502 }; }
  const refunded = already + amt.value, full = refunded >= total, now = new Date();
  await db.collection("payments").updateOne({ paymentId }, { $set: { status: full ? "refunded" : "partially_refunded", refundAmountCents: refunded, refundedAt: now, refundReason: (o.reason ?? "").slice(0, 200), refundedBy: o.by, updatedAt: now } });
  if (full) await refundShopOrders(db, [paymentId]);
  return { ok: true, refundedCents: amt.value, totalRefundedCents: refunded, viaProvider };
}
