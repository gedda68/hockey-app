// lib/insights/reminders.ts
// Did the overdue-fee reminders work? For every reminded payment or instalment: whether it was paid, and how soon after
// the last reminder. Pure: the loader passes in the reminders and what became of each. Only the latest reminder time is
// kept per item, so "within a week" is measured from the last reminder sent.

export const REMINDER_STAGE_LABEL: Record<number, string> = { 1: "1 day overdue", 7: "7 days overdue", 14: "14 days overdue", 28: "28 days overdue" };
export const WITHIN_DAYS = 7;

export interface ReminderItem {
  key: string; stages: number[]; lastSentAt: string; amountCents: number;
  /** When it was paid, or null if it is still unpaid. */
  paidAt: string | null;
  /** When each reminder went out. Only kept for reminders sent after this was introduced. */
  history?: { stage: number; at: string }[];
}
type Outcome = "within" | "later" | "before" | "unpaid";

export interface ReminderReport {
  from: string; to: string;
  totals: { reminded: number; paid: number; paidWithinWeek: number; stillUnpaid: number; weekPct: number | null; paidPct: number | null; recoveredCents: number; outstandingCents: number };
  byStage: { stage: number; label: string; reminded: number; paidWithinWeek: number; paidLater: number; stillUnpaid: number; weekPct: number | null; outstandingCents: number }[];
  /** Each reminder on its own: how many were sent in the period and how many of those were paid within a week of it. */
  perReminder: { stage: number; label: string; sent: number; paidWithinWeek: number; stillUnpaid: number; weekPct: number | null }[];
  byMonth: { month: string; reminded: number; paid: number; paidPct: number | null }[];
  notes: string[];
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);

export function outcomeOf(it: Pick<ReminderItem, "lastSentAt" | "paidAt">): Outcome {
  if (!it.paidAt) return "unpaid";
  const gap = Date.parse(it.paidAt) - Date.parse(it.lastSentAt);
  if (!Number.isFinite(gap)) return "later";
  if (gap < 0) return "before";
  return gap <= WITHIN_DAYS * 86_400_000 ? "within" : "later";
}

export function reminderReport(o: { from: string; to: string; items: ReminderItem[] }): ReminderReport {
  const t = { reminded: 0, paid: 0, paidWithinWeek: 0, stillUnpaid: 0, recoveredCents: 0, outstandingCents: 0 };
  const stage = new Map<number, { reminded: number; paidWithinWeek: number; paidLater: number; stillUnpaid: number; outstandingCents: number }>();
  const month = new Map<string, { reminded: number; paid: number }>();
  for (const it of o.items) {
    const day = it.lastSentAt.slice(0, 10);
    if (day < o.from || day > o.to || !it.stages.length) continue;
    const top = Math.max(...it.stages);
    const out = outcomeOf(it);
    const s = stage.get(top) ?? { reminded: 0, paidWithinWeek: 0, paidLater: 0, stillUnpaid: 0, outstandingCents: 0 };
    const mo = month.get(day.slice(0, 7)) ?? { reminded: 0, paid: 0 };
    t.reminded++; s.reminded++; mo.reminded++;
    if (out === "unpaid") { t.stillUnpaid++; s.stillUnpaid++; t.outstandingCents += it.amountCents; s.outstandingCents += it.amountCents; }
    else {
      mo.paid++;
      // Paid before the last reminder went out: the reminder crossed with the payment, so it can't take the credit.
      if (out === "before") { /* counted as paid, not as a result of the reminder */ t.paid++; s.paidLater++; }
      else { t.paid++; t.recoveredCents += it.amountCents; if (out === "within") { t.paidWithinWeek++; s.paidWithinWeek++; } else s.paidLater++; }
    }
    stage.set(top, s); month.set(day.slice(0, 7), mo);
  }
  const per = new Map<number, { sent: number; paidWithinWeek: number; stillUnpaid: number }>();
  for (const it of o.items) for (const h of it.history ?? []) {
    const day = h.at.slice(0, 10);
    if (day < o.from || day > o.to) continue;
    const v = per.get(h.stage) ?? { sent: 0, paidWithinWeek: 0, stillUnpaid: 0 };
    v.sent++;
    if (!it.paidAt) v.stillUnpaid++;
    else { const gap = Date.parse(it.paidAt) - Date.parse(h.at); if (gap >= 0 && gap <= WITHIN_DAYS * 86_400_000) v.paidWithinWeek++; }
    per.set(h.stage, v);
  }
  return {
    from: o.from, to: o.to,
    perReminder: [...per].sort((a, b) => a[0] - b[0]).map(([st, v]) => ({ stage: st, label: REMINDER_STAGE_LABEL[st] ?? `${st} days overdue`, ...v, weekPct: pct(v.paidWithinWeek, v.sent) })),
    totals: { ...t, weekPct: pct(t.paidWithinWeek, t.reminded), paidPct: pct(t.paid, t.reminded) },
    byStage: [...stage].sort((a, b) => a[0] - b[0]).map(([st, v]) => ({ stage: st, label: REMINDER_STAGE_LABEL[st] ?? `${st} days overdue`, ...v, weekPct: pct(v.paidWithinWeek, v.reminded) })),
    byMonth: [...month].sort((a, b) => a[0].localeCompare(b[0])).map(([m, v]) => ({ month: m, ...v, paidPct: pct(v.paid, v.reminded) })),
    notes: [
      `"Paid within a week" means paid in the ${WITHIN_DAYS} days after the last reminder was sent. Some of those people would have paid anyway, so this shows what followed the reminder, not proof it caused the payment.`,
      "Items are grouped by the latest reminder each has had, and the date used is when that reminder went out. A later reminder is only sent if the earlier ones didn't bring payment.",
      "The table of each reminder only includes reminders sent since each one's date began to be recorded, so it fills up over time. A person paid within a week of a reminder is counted for every reminder in the week before payment, so the stages overlap a little.",
      "Money counted as recovered is only for items paid after the last reminder. Items paid before it (the reminder and the payment crossed) are counted as paid but not as recovered.",
    ],
  };
}
