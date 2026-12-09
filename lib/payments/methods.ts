// lib/payments/methods.ts — the ways a payment can be made, which are switched on, and what to tell the payer for the
// manual ones. Pure: no database, no network.

export type Method = "stripe" | "paypal" | "payid" | "transfer" | "cash" | "other";
export const METHODS: Method[] = ["stripe", "paypal", "payid", "transfer", "cash", "other"];
export const ONLINE: Method[] = ["stripe", "paypal"]; // paid on the provider's page, confirmed by the provider
export const LABELS: Record<Method, string> = { stripe: "Card (Stripe)", paypal: "PayPal", payid: "PayID", transfer: "Bank transfer", cash: "Cash", other: "Other" };
export const isMethod = (m: unknown): m is Method => METHODS.includes(m as Method);

/** What an organisation sets up so people can pay it directly. */
export interface PaymentSettings {
  /**
   * Card (Stripe). `accountId` is this organisation's own Stripe Connect account (acct_…): card payments are paid to it.
   * `disabled` switches card payments off for this organisation even though the platform offers them.
   */
  stripe?: { accountId?: string; disabled?: boolean };
  /** PayPal. `email` is this organisation's PayPal business account that gets paid; `disabled` switches it off. */
  paypal?: { email?: string; disabled?: boolean };
  /** Any other way to pay (EFTPS at the canteen, cheque, a payment app...): a label and what the payer should do. */
  other?: { label: string; instructions: string };
  payid?: { id: string; name: string };
  transfer?: { accountName: string; bsb: string; accountNumber: string };
  cash?: { note: string };
}

/** What the platform has credentials for (read from the environment by the caller). */
export interface Providers { stripe: boolean; paypal: boolean }

/**
 * The methods a payer can choose. Card and PayPal need platform credentials; PayID, transfer and cash need the organisation
 * to have filled in the details. `mode`: "live" uses the real providers, "simulate" offers a pretend card only, "none" offers
 * only the manual methods.
 */
export function availableMethods(mode: "stripe" | "simulate" | "none", providers: Providers, s: PaymentSettings): Method[] {
  const out: Method[] = [];
  if (mode === "simulate") out.push("stripe");
  else if (mode === "stripe") { if (providers.stripe && !s.stripe?.disabled) out.push("stripe"); if (providers.paypal && !s.paypal?.disabled) out.push("paypal"); }
  if (s.payid?.id) out.push("payid");
  if (s.transfer?.accountNumber && s.transfer.bsb) out.push("transfer");
  if (s.cash) out.push("cash");
  if (s.other?.instructions) out.push("other");
  return out;
}

/** A short reference to quote when paying by PayID or transfer, so the treasurer can match the money to the payment. */
export function paymentReference(paymentIdOrOrderId: string): string {
  return paymentIdOrOrderId.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(-12);
}

export function manualInstructions(method: Method, s: PaymentSettings, reference: string, totalCents: number): string[] {
  const amount = `$${(totalCents / 100).toFixed(2)}`;
  if (method === "payid" && s.payid) return [`Pay ${amount} to PayID ${s.payid.id} (${s.payid.name}).`, `Put this reference in the description: ${reference}.`, "We will mark it paid when the money arrives."];
  if (method === "transfer" && s.transfer) return [`Transfer ${amount} to ${s.transfer.accountName}, BSB ${s.transfer.bsb}, account ${s.transfer.accountNumber}.`, `Use this reference: ${reference}.`, "We will mark it paid when the money arrives."];
  if (method === "other" && s.other) return [`Pay ${amount} by: ${s.other.label || "other"}.`, s.other.instructions, `Quote this reference: ${reference}.`, "We will mark it paid when it is received."];
  if (method === "cash") return [`Bring ${amount} in cash.`, s.cash?.note || "Hand it to the treasurer or at the door.", `Quote this reference: ${reference}.`];
  return [];
}

const digits = (s: string) => s.replace(/\D/g, "");
export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

/** Tidies and checks what the settings form sends. Blank sections are dropped. */
export function validSettings(b: Record<string, unknown>): Checked<PaymentSettings> {
  const out: PaymentSettings = {};
  const p = (b.payid ?? {}) as Record<string, unknown>;
  const pid = String(p.id ?? "").trim().slice(0, 100);
  if (pid) {
    const phone = digits(pid), isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(pid), isAbn = /^\d{11}$/.test(phone), isMobile = /^04\d{8}$/.test(phone);
    if (!isEmail && !isAbn && !isMobile) return { ok: false, error: "A PayID is an email address, a mobile number or an 11-digit ABN." };
    const name = String(p.name ?? "").trim().slice(0, 100);
    if (!name) return { ok: false, error: "Enter the name that shows when someone pays the PayID." };
    out.payid = { id: pid, name };
  }
  const t = (b.transfer ?? {}) as Record<string, unknown>;
  const acct = digits(String(t.accountNumber ?? "")), bsb = digits(String(t.bsb ?? ""));
  if (acct || bsb || String(t.accountName ?? "").trim()) {
    if (!/^\d{6}$/.test(bsb)) return { ok: false, error: "The BSB is 6 digits." };
    if (!/^\d{5,10}$/.test(acct)) return { ok: false, error: "The account number is 5 to 10 digits." };
    const accountName = String(t.accountName ?? "").trim().slice(0, 100);
    if (!accountName) return { ok: false, error: "Enter the account name." };
    out.transfer = { accountName, bsb: `${bsb.slice(0, 3)}-${bsb.slice(3)}`, accountNumber: acct };
  }
  const st = (b.stripe ?? {}) as Record<string, unknown>;
  const acct0 = String(st.accountId ?? "").trim();
  if (acct0 && !/^acct_[A-Za-z0-9]{8,40}$/.test(acct0)) return { ok: false, error: "A Stripe account id looks like acct_1AbCdEfGhIjKlMnO (from your Stripe Connect settings)." };
  if (acct0 || st.disabled === true) out.stripe = { ...(acct0 ? { accountId: acct0 } : {}), ...(st.disabled === true ? { disabled: true } : {}) };
  const pp = (b.paypal ?? {}) as Record<string, unknown>;
  const ppEmail = String(pp.email ?? "").trim().slice(0, 120);
  if (ppEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(ppEmail)) return { ok: false, error: "Enter the email address of the PayPal business account that should be paid." };
  if (ppEmail || pp.disabled === true) out.paypal = { ...(ppEmail ? { email: ppEmail } : {}), ...(pp.disabled === true ? { disabled: true } : {}) };
  const ot = (b.other ?? {}) as Record<string, unknown>;
  const otInstr = String(ot.instructions ?? "").trim().slice(0, 300), otLabel = String(ot.label ?? "").trim().slice(0, 40);
  if (otInstr || otLabel) {
    if (!otLabel) return { ok: false, error: "Give the other payment method a name, like Cheque or EFTPOS at the canteen." };
    if (!otInstr) return { ok: false, error: "Say how people pay by " + otLabel + "." };
    out.other = { label: otLabel, instructions: otInstr };
  }
  const c = (b.cash ?? {}) as Record<string, unknown>;
  if (c.enabled === true) out.cash = { note: String(c.note ?? "").trim().slice(0, 200) };
  return { ok: true, value: out };
}

// ── Refunds ──────────────────────────────────────────────────────────────────

export interface RefundInput { totalCents: number; alreadyRefundedCents: number; requestedCents?: number }
/** How much to refund: the amount asked for, or everything left. Never more than what is left. */
export function refundAmount(i: RefundInput): Checked<number> {
  const left = i.totalCents - i.alreadyRefundedCents;
  if (left <= 0) return { ok: false, error: "This payment has already been refunded in full." };
  const want = i.requestedCents === undefined ? left : Math.round(i.requestedCents);
  if (!Number.isFinite(want) || want <= 0) return { ok: false, error: "Enter an amount to refund." };
  if (want > left) return { ok: false, error: `Only $${(left / 100).toFixed(2)} is left to refund.` };
  return { ok: true, value: want };
}
