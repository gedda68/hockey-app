// lib/insights/checkouts.ts
// Online checkouts that were started but not finished, and whether the money came in some other way afterwards.
// Pure: the loader passes in the attempts and the status of the payments each one covered.

type Attempt = { attemptId: string; method: string; totalCents: number; status: string; createdAt: Date | string; paymentIds: string[] };

export interface CheckoutReport {
  from: string; to: string;
  totals: { started: number; paid: number; abandoned: number; inProgress: number; completionPct: number | null; abandonedCents: number; recoveredCents: number; stillUnpaidCents: number };
  byMethod: { method: string; started: number; paid: number; abandoned: number; completionPct: number | null; abandonedCents: number }[];
  byMonth: { month: string; started: number; paid: number; abandoned: number }[];
  notes: string[];
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
const iso = (d: Date | string) => (d instanceof Date ? d.toISOString() : String(d));

/** A checkout still "started" after this long counts as abandoned rather than in progress. */
export const ABANDON_AFTER_HOURS = 2;

export function checkoutReport(o: { from: string; to: string; now: Date; attempts: Attempt[]; paymentStatus: Map<string, string> }): CheckoutReport {
  const cutoff = o.now.getTime() - ABANDON_AFTER_HOURS * 3_600_000;
  const t = { started: 0, paid: 0, abandoned: 0, inProgress: 0, abandonedCents: 0, recoveredCents: 0, stillUnpaidCents: 0 };
  const method = new Map<string, { started: number; paid: number; abandoned: number; abandonedCents: number }>();
  const month = new Map<string, { started: number; paid: number; abandoned: number }>();
  for (const a of o.attempts) {
    const at = iso(a.createdAt);
    if (at.slice(0, 10) < o.from || at.slice(0, 10) > o.to) continue;
    const m = method.get(a.method) ?? { started: 0, paid: 0, abandoned: 0, abandonedCents: 0 };
    const mo = month.get(at.slice(0, 7)) ?? { started: 0, paid: 0, abandoned: 0 };
    t.started++; m.started++; mo.started++;
    if (a.status === "paid") { t.paid++; m.paid++; mo.paid++; }
    else if (new Date(at).getTime() > cutoff) t.inProgress++;
    else {
      t.abandoned++; m.abandoned++; mo.abandoned++; t.abandonedCents += a.totalCents; m.abandonedCents += a.totalCents;
      const paid = a.paymentIds.length > 0 && a.paymentIds.every((id) => ["paid", "partially_refunded", "refunded"].includes(o.paymentStatus.get(id) ?? ""));
      if (paid) t.recoveredCents += a.totalCents; else t.stillUnpaidCents += a.totalCents;
    }
    method.set(a.method, m); month.set(at.slice(0, 7), mo);
  }
  const finished = t.paid + t.abandoned;
  const notes = ["A checkout counts as abandoned when it was started more than two hours ago and never completed. Cash, PayID and bank transfers are not included because they have no online checkout.", "\"Paid some other way\" means every payment in the abandoned checkout is now paid, so the payer came back and finished it differently."];
  if (!t.started) notes.unshift("No online checkouts were started in this period.");
  return {
    from: o.from, to: o.to,
    totals: { ...t, completionPct: pct(t.paid, finished) },
    byMethod: [...method].map(([k, v]) => ({ method: k, ...v, completionPct: pct(v.paid, v.paid + v.abandoned) })).sort((a, b) => b.started - a.started),
    byMonth: [...month].map(([k, v]) => ({ month: k, ...v })).sort((a, b) => a.month.localeCompare(b.month)),
    notes,
  };
}
