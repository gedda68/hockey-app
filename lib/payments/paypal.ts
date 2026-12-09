// lib/payments/paypal.ts — a small PayPal Orders v2 client using fetch (no SDK).
//   PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET   from the PayPal developer dashboard
//   PAYPAL_ENV = "live" | "sandbox"           default sandbox
// Money moves to the PayPal business account these credentials belong to.

export const isPayPalConfigured = (): boolean => Boolean(process.env.PAYPAL_CLIENT_ID?.trim() && process.env.PAYPAL_CLIENT_SECRET?.trim());
const base = () => (process.env.PAYPAL_ENV?.trim().toLowerCase() === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com");

async function token(): Promise<string> {
  const auth = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString("base64");
  const r = await fetch(`${base()}/v1/oauth2/token`, { method: "POST", headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error("PayPal sign-in failed");
  return j.access_token as string;
}
async function call<T>(path: string, body?: unknown, requestId?: string): Promise<T> {
  const r = await fetch(`${base()}${path}`, { method: "POST", headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", ...(requestId ? { "PayPal-Request-Id": requestId } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`PayPal error: ${(j as { message?: string }).message ?? r.status}`);
  return j as T;
}

export const dollars = (cents: number): string => (cents / 100).toFixed(2);

/** `payeeEmail`: the organisation's own PayPal business account to be paid (needs the platform's PayPal app to be allowed to take payments for it). */
export async function createOrder(o: { attemptId: string; totalCents: number; description: string; returnUrl: string; cancelUrl: string; payeeEmail?: string }): Promise<{ id: string; approveUrl: string }> {
  const j = await call<{ id: string; links: { rel: string; href: string }[] }>("/v2/checkout/orders", {
    intent: "CAPTURE",
    purchase_units: [{ ...(o.payeeEmail ? { payee: { email_address: o.payeeEmail } } : {}), reference_id: o.attemptId, custom_id: o.attemptId, description: o.description.slice(0, 120), amount: { currency_code: "AUD", value: dollars(o.totalCents) } }],
    payment_source: { paypal: { experience_context: { return_url: o.returnUrl, cancel_url: o.cancelUrl, user_action: "PAY_NOW", shipping_preference: "NO_SHIPPING" } } },
  }, o.attemptId);
  const approveUrl = j.links.find((l) => l.rel === "payer-action" || l.rel === "approve")?.href;
  if (!approveUrl) throw new Error("PayPal didn't return a payment link");
  return { id: j.id, approveUrl };
}

export interface Capture { status: string; captureId: string; amountCents: number }
export async function captureOrder(orderId: string): Promise<Capture> {
  const j = await call<{ status: string; purchase_units?: { payments?: { captures?: { id: string; status: string; amount: { value: string } }[] } }[] }>(`/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, undefined, `capture-${orderId}`);
  const c = j.purchase_units?.[0]?.payments?.captures?.[0];
  return { status: c?.status ?? j.status, captureId: c?.id ?? "", amountCents: Math.round(Number(c?.amount.value ?? 0) * 100) };
}

export async function refundCapture(captureId: string, cents: number, requestId: string): Promise<{ id: string; status: string }> {
  return call(`/v2/payments/captures/${encodeURIComponent(captureId)}/refund`, { amount: { currency_code: "AUD", value: dollars(cents) } }, requestId);
}
