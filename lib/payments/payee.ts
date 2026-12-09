// lib/payments/payee.ts — how a paid person (umpire, technical official, coach, ...) wants to be paid. One profile per
// person, shared by every association and club that owes them money.

export type PayoutMethod = "bank" | "paypal" | "payid";
export interface PayoutDetails { method: PayoutMethod; accountName?: string; bsb?: string; accountNumber?: string; paypalEmail?: string; payid?: string; abn?: string }

export function validPayout(raw: Record<string, unknown>): { ok: true; value: PayoutDetails } | { ok: false; error: string } {
  const s = (k: string, n = 80) => String(raw[k] ?? "").trim().slice(0, n);
  const method = s("method") as PayoutMethod;
  const abn = s("abn", 14).replace(/\s/g, "");
  if (abn && !/^\d{11}$/.test(abn)) return { ok: false, error: "An ABN is 11 digits." };
  const extra = abn ? { abn } : {};
  if (method === "bank") {
    const bsb = s("bsb", 8).replace(/\D/g, ""), acc = s("accountNumber", 12).replace(/\D/g, ""), name = s("accountName");
    if (!name) return { ok: false, error: "Enter the name on the bank account." };
    if (bsb.length !== 6) return { ok: false, error: "A BSB is 6 digits." };
    if (acc.length < 6 || acc.length > 10) return { ok: false, error: "An account number is 6 to 10 digits." };
    return { ok: true, value: { method, accountName: name, bsb: `${bsb.slice(0, 3)}-${bsb.slice(3)}`, accountNumber: acc, ...extra } };
  }
  if (method === "paypal") {
    const email = s("paypalEmail", 120);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, error: "Enter the email address of your PayPal account." };
    return { ok: true, value: { method, paypalEmail: email, ...extra } };
  }
  if (method === "payid") {
    const id = s("payid", 120);
    if (id.length < 3) return { ok: false, error: "Enter your PayID (email, mobile or ABN)." };
    return { ok: true, value: { method, payid: id, accountName: s("accountName") || undefined, ...extra } };
  }
  return { ok: false, error: "Choose bank transfer, PayPal or PayID." };
}

/** What the payee sees back (and what staff see in lists): enough to recognise, never the whole account number. */
export function maskedPayout(p: PayoutDetails | null | undefined): string {
  if (!p) return "Not set up";
  if (p.method === "bank") return `Bank ${p.bsb ?? ""} •••• ${(p.accountNumber ?? "").slice(-3)}`.trim();
  if (p.method === "paypal") return `PayPal ${p.paypalEmail ?? ""}`;
  return `PayID ${p.payid ?? ""}`;
}
