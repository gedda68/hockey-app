// lib/finance/fineReminders.ts — reminders for fines that are still unpaid. The fined association's finance people are
// reminded 14, 28 and 42 days after the fine was issued; the last one is marked final and also tells the issuer.
// Each reminder goes out once (recorded on the invoice), and nothing is sent for a fine that is paid or waived.
import type { Db } from "mongodb";
import { INVOICES_COL, notifyAssociation } from "@/lib/finance/fines";

type Doc = Record<string, unknown>;
export const REMINDER_DAYS = [14, 28, 42] as const;
const DAY = 86_400_000;
const money = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Which reminder (1-3) is due for this invoice, or null. A fine long overdue gets the next one, not all at once. */
export function reminderDue(inv: Doc, now: Date): number | null {
  if (inv.kind !== "fine" || inv.status !== "issued" || typeof inv.issuedAt !== "string") return null;
  const sent = Number(inv.remindersSent ?? 0);
  if (sent >= REMINDER_DAYS.length) return null;
  const age = (now.getTime() - Date.parse(inv.issuedAt)) / DAY;
  return age >= REMINDER_DAYS[sent] ? sent + 1 : null;
}

export function reminderText(inv: Doc, n: number, now: Date): { title: string; message: string; final: boolean } {
  const days = Math.floor((now.getTime() - Date.parse(String(inv.issuedAt))) / DAY);
  const final = n >= REMINDER_DAYS.length;
  const amount = money(Number(inv.amountCents ?? 0));
  return {
    final,
    title: final ? `Final reminder: fine of ${amount} unpaid` : `Reminder: fine of ${amount} unpaid`,
    message: `${String(inv.description ?? "Fine")} was issued ${days} days ago and has not been paid.${final ? " This is the last automatic reminder." : ""} Please arrange payment with the association that issued it.`,
  };
}

export async function sendFineReminders(db: Db, now = new Date(), dryRun = false): Promise<{ scanned: number; sent: number; ids: string[] }> {
  const open = (await db.collection(INVOICES_COL).find({ kind: "fine", status: "issued" }).limit(5000).toArray()) as Doc[];
  let sent = 0; const ids: string[] = [];
  for (const inv of open) {
    const n = reminderDue(inv, now);
    if (!n) continue;
    ids.push(String(inv.invoiceId));
    if (dryRun) continue;
    // Claim first so two overlapping runs cannot both send the same reminder.
    const claimed = await db.collection(INVOICES_COL).updateOne({ invoiceId: inv.invoiceId, status: "issued", $or: [{ remindersSent: { $exists: false } }, { remindersSent: n - 1 }] }, { $set: { remindersSent: n, lastReminderAt: now.toISOString() }, $push: { reminderHistory: { n, at: now.toISOString() } } as never });
    if (!claimed.modifiedCount) continue;
    const t = reminderText(inv, n, now);
    await notifyAssociation(db, String(inv.billedAssociationId), { kind: "fine", title: t.title, message: t.message, link: "/admin/finance-summary", refId: `${inv.invoiceId}-reminder-${n}`, now });
    if (t.final && inv.issuerAssociationId !== inv.billedAssociationId) {
      await notifyAssociation(db, String(inv.issuerAssociationId), { kind: "fine", title: `Fine of ${money(Number(inv.amountCents ?? 0))} still unpaid`, message: `${String(inv.description ?? "Fine")} has been unpaid for ${REMINDER_DAYS[REMINDER_DAYS.length - 1]}+ days after three reminders. You may want to follow it up directly.`, link: "/admin/finance-summary", refId: `${inv.invoiceId}-issuer-followup`, now });
    }
    sent++;
  }
  return { scanned: open.length, sent, ids };
}
