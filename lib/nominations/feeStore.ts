// lib/nominations/feeStore.ts — creates the bill for a nomination fee and keeps its status in step with the payment.
import type { Db } from "mongodb";
import { notifyMember } from "@/lib/exemptions/notify";
import { dollars, gstOf, statusFromPayment, type NominationFee, type WindowFee } from "@/lib/nominations/fee";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const newPaymentId = () => `PAY-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

/**
 * Creates the pending payment for a nomination and returns the fee to store on the nomination.
 * Payments are in dollars like the rest of the payments collection; the cents are kept alongside.
 */
export async function createNominationFee(db: Db, o: { fee: WindowFee; memberId: string; nominationId: string; windowId: string; windowTitle: string; seasonYear: string; scopeType: string; scopeId: string; by: string; now?: Date }): Promise<NominationFee> {
  const now = o.now ?? new Date();
  const paymentId = newPaymentId();
  const gst = gstOf(o.fee.amountCents, o.fee.gstIncluded);
  await db.collection("payments").insertOne({
    paymentId, memberId: o.memberId, amount: o.fee.amountCents / 100, amountCents: o.fee.amountCents, gstIncluded: o.fee.gstIncluded, gstAmountCents: gst,
    status: "pending", kind: "nomination-fee", nominationId: o.nominationId, windowId: o.windowId, seasonYear: o.seasonYear,
    ...(o.scopeType === "club" ? { clubId: o.scopeId } : { associationId: o.scopeId }),
    lineItems: [{ itemId: "nomination-fee", description: `${o.fee.label}: ${o.windowTitle}`, amount: o.fee.amountCents / 100 }],
    createdBy: o.by, createdAt: now, updatedAt: now,
  });
  return { paymentId, amountCents: o.fee.amountCents, gstAmountCents: gst, label: o.fee.label, status: "pending", refund: o.fee.refund };
}

/** Reads the payment and returns the fee as it now stands (not saved). */
export async function currentFee(db: Db, fee: NominationFee | undefined | null): Promise<NominationFee | null> {
  if (!fee) return null;
  const p = (await db.collection("payments").findOne({ paymentId: fee.paymentId })) as Doc | null;
  const status = statusFromPayment(fee.status, p?.status as string | undefined);
  return status === fee.status ? fee : { ...fee, status, ...(status === "paid" && !fee.paidAt ? { paidAt: p?.paidDate ? new Date(p.paidDate).toISOString() : new Date().toISOString() } : {}) };
}

/** Tells the nominee what they owe and how to pay. Never throws. */
export async function notifyFeeDue(db: Db, memberId: string, fee: NominationFee, windowTitle: string, payTo: string, clubId?: string): Promise<void> {
  await notifyMember(db, memberId, {
    key: `fee:${fee.paymentId}`, type: "nomination-fee", link: "/admin/nominate", clubId,
    title: "Nomination fee due",
    message: `${fee.label} of ${dollars(fee.amountCents)}${fee.gstAmountCents ? ` (includes GST ${dollars(fee.gstAmountCents)})` : ""} is due for "${windowTitle}". Pay ${payTo}; your nomination can't be approved until it is paid.`,
  });
}
