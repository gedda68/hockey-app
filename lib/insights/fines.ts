// lib/insights/fines.ts
// Fines between associations and how the reminders went: for fines issued in the period, how many were paid, waived or are
// still open, split by how many reminders each had, and (from when reminders began to be dated) how soon after each
// reminder the fine was paid. Pure: the loader passes in the invoices.
export const FINE_WITHIN_DAYS = 7;
const DAY = 86_400_000;

export interface FineInvoice {
  invoiceId: string; issuerAssociationId: string; billedAssociationId: string; amountCents: number;
  status: string; issuedAt: string; paidAt?: string | null; remindersSent?: number;
  reminderHistory?: { n: number; at: string }[];
}
export interface FineSide {
  total: number; paid: number; waived: number; open: number; paidCents: number; openCents: number; avgDaysToPay: number | null; paidPct: number | null;
  byReminders: { sent: number; label: string; fines: number; paid: number; waived: number; open: number; openCents: number; paidPct: number | null }[];
  perReminder: { n: number; sent: number; paidWithinWeek: number; open: number; weekPct: number | null }[];
}
export interface FinesReport { from: string; to: string; issued: FineSide; billed: FineSide; notes: string[] }

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
const sentLabel = (n: number) => (n === 0 ? "No reminder sent" : n === 1 ? "1 reminder" : `${n} reminders`);

export function fineSide(invoices: FineInvoice[]): FineSide {
  const s = { total: 0, paid: 0, waived: 0, open: 0, paidCents: 0, openCents: 0 };
  const days: number[] = [];
  const by = new Map<number, { fines: number; paid: number; waived: number; open: number; openCents: number }>();
  const per = new Map<number, { sent: number; paidWithinWeek: number; open: number }>();
  for (const f of invoices) {
    const n = Math.max(0, Math.min(3, Number(f.remindersSent ?? 0)));
    const b = by.get(n) ?? { fines: 0, paid: 0, waived: 0, open: 0, openCents: 0 };
    s.total++; b.fines++;
    if (f.status === "paid") {
      s.paid++; b.paid++; s.paidCents += f.amountCents;
      if (f.paidAt) { const d = (Date.parse(f.paidAt) - Date.parse(f.issuedAt)) / DAY; if (Number.isFinite(d) && d >= 0) days.push(d); }
    } else if (f.status === "waived") { s.waived++; b.waived++; }
    else { s.open++; b.open++; s.openCents += f.amountCents; b.openCents += f.amountCents; }
    by.set(n, b);
    for (const h of f.reminderHistory ?? []) {
      const v = per.get(h.n) ?? { sent: 0, paidWithinWeek: 0, open: 0 };
      v.sent++;
      if (f.status === "issued" || (f.status !== "paid" && f.status !== "waived")) v.open++;
      else if (f.status === "paid" && f.paidAt) { const gap = Date.parse(f.paidAt) - Date.parse(h.at); if (gap >= 0 && gap <= FINE_WITHIN_DAYS * DAY) v.paidWithinWeek++; }
      per.set(h.n, v);
    }
  }
  return {
    ...s, avgDaysToPay: days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null, paidPct: pct(s.paid, s.total),
    byReminders: [...by].sort((a, b) => a[0] - b[0]).map(([n, v]) => ({ sent: n, label: sentLabel(n), ...v, paidPct: pct(v.paid, v.fines) })),
    perReminder: [...per].sort((a, b) => a[0] - b[0]).map(([n, v]) => ({ n, ...v, weekPct: pct(v.paidWithinWeek, v.sent) })),
  };
}

export function finesReport(o: { from: string; to: string; assocId: string; invoices: FineInvoice[] }): FinesReport {
  const inPeriod = o.invoices.filter((f) => { const d = f.issuedAt.slice(0, 10); return d >= o.from && d <= o.to; });
  return {
    from: o.from, to: o.to,
    issued: fineSide(inPeriod.filter((f) => f.issuerAssociationId === o.assocId)),
    billed: fineSide(inPeriod.filter((f) => f.billedAssociationId === o.assocId && f.issuerAssociationId !== o.assocId)),
    notes: [
      "Reminders go to the fined association 14, 28 and 42 days after a fine is issued, once each, and stop when the fine is paid or waived. The last one also tells the issuer.",
      "Fines are counted by the date they were issued. 'Reminders sent' is how many had gone out so far, so a fine that was paid quickly naturally shows few reminders.",
      `The reminder-by-reminder table only includes reminders sent since their dates began to be recorded, and counts a fine as paid within a week if it was paid in the ${FINE_WITHIN_DAYS} days after that reminder. It shows what followed a reminder, not proof it caused payment.`,
    ],
  };
}
