// lib/nominations/fee.ts
// A nomination window can carry a fee (usually an association's representative selection). The nominee is billed
// when they are nominated; the nomination can't be approved until the fee is paid or waived; a fee paid for a
// nomination that is withdrawn before the window closes is flagged for refund when the window allows it.
// Pure: no database.

export const MAX_FEE_CENTS = 500_000;
export const MIN_WAIVE_REASON = 15;
export const REFUND_RULES = ["until_close", "never"] as const;
export type RefundRule = (typeof REFUND_RULES)[number];
export const REFUND_LABEL: Record<RefundRule, string> = { until_close: "Refundable if withdrawn before the window closes", never: "Not refundable" };

export interface WindowFee { amountCents: number; label: string; gstIncluded: boolean; refund: RefundRule }

export type FeeStatus = "pending" | "paid" | "waived" | "refund_due" | "refunded" | "cancelled";
export interface NominationFee {
  paymentId: string; amountCents: number; gstAmountCents: number; label: string; status: FeeStatus; refund: RefundRule;
  paidAt?: string; waived?: { by: string; byName?: string; reason: string; at: string }; refundDueAt?: string; refundedAt?: string;
}

/** The GST part of a price that includes 10% GST (a tenth of the price excluding it). */
export const gstOf = (amountCents: number, gstIncluded: boolean): number => (gstIncluded ? Math.round(amountCents / 11) : 0);

/** A fee set on a window: null clears it. Amount in dollars or cents is accepted as `amountCents` only. */
export function cleanFee(raw: unknown): { ok: true; fee: WindowFee | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined || raw === false) return { ok: true, fee: null };
  if (typeof raw !== "object") return { ok: false, error: "The fee isn't valid" };
  const r = raw as Record<string, unknown>;
  const amountCents = Number(r.amountCents);
  if (!Number.isInteger(amountCents) || amountCents <= 0) return { ok: false, error: "Enter a fee greater than zero, or remove the fee" };
  if (amountCents > MAX_FEE_CENTS) return { ok: false, error: `A nomination fee can't be more than $${MAX_FEE_CENTS / 100}` };
  const label = (typeof r.label === "string" ? r.label.trim() : "").slice(0, 80) || "Nomination fee";
  const refund = (REFUND_RULES as readonly string[]).includes(String(r.refund)) ? (r.refund as RefundRule) : "until_close";
  return { ok: true, fee: { amountCents, label, gstIncluded: r.gstIncluded !== false, refund } };
}

/** Why a nomination can't be approved yet because of its fee, or null. */
export function feeBlock(fee: Pick<NominationFee, "status"> | undefined | null): string | null {
  if (!fee) return null;
  if (fee.status === "paid" || fee.status === "waived") return null;
  if (fee.status === "pending") return "The nomination fee hasn't been paid yet. Record the payment or waive the fee first.";
  return `The nomination fee is ${fee.status.replace("_", " ")}, so this nomination can't be approved.`;
}

/** Status of the fee from the payment it is attached to. A waiver stays a waiver. */
export function statusFromPayment(current: FeeStatus, paymentStatus: string | undefined): FeeStatus {
  if (current === "waived" || current === "refunded" || current === "refund_due") return current;
  if (paymentStatus === "paid") return "paid";
  if (paymentStatus === "refunded") return "refunded";
  if (paymentStatus === "cancelled" || paymentStatus === "failed") return current === "paid" ? "paid" : "cancelled";
  return current === "paid" ? "paid" : "pending";
}

export const WAIVER_ROLES = ["super-admin", "association-admin", "club-admin"] as const;

export interface WaiveCheck { role: string; isNominee: boolean; reason?: string }
export function waiveProblem(c: WaiveCheck): string | null {
  if (!(WAIVER_ROLES as readonly string[]).includes(c.role)) return "Only an administrator can waive a fee";
  if (c.isNominee) return "You can't waive your own fee. Ask another administrator.";
  if ((c.reason ?? "").trim().length < MIN_WAIVE_REASON) return `Give the reason for waiving the fee (at least ${MIN_WAIVE_REASON} characters)`;
  return null;
}

/** What happens to the fee when a nomination is withdrawn or declined. */
export function onWithdraw(fee: NominationFee | undefined | null, closeDate: string | undefined, now = new Date()): { status: FeeStatus; note?: string } | null {
  if (!fee) return null;
  if (fee.status === "pending") return { status: "cancelled", note: "Withdrawn before payment" };
  if (fee.status === "paid") {
    const open = !!closeDate && now.getTime() <= Date.parse(closeDate);
    if (fee.refund === "until_close" && open) return { status: "refund_due", note: "Withdrawn before the window closed" };
    return null;
  }
  return null;
}

export const dollars = (cents: number): string => `$${(cents / 100).toFixed(2)}`;
