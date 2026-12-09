// lib/officiating/centralPayments.ts
// The central umpire payment system. Every association records what it owes an umpire as payment lines; lines from
// associations that pay "centrally" are gathered here by the umpire's person id, so one person gets one statement and
// one payment no matter how many associations they umpired for.

export type CentralLine = {
  paymentLineId: string;
  associationId: string;
  payeePersonId?: string;
  umpireId: string;
  amountCents: number | null;
  currency: string;
  status: "pending" | "approved" | "paid";
  payoutMethod?: "association" | "central";
  batchId?: string | null;
  guest?: boolean;
  fixtureId?: string;
  paidAt?: string | null;
};

export type PayeeStatement = {
  payeePersonId: string;
  lines: number;
  /** Total per currency, in cents. */
  totals: Record<string, number>;
  /** Owed by each association, per currency. */
  byAssociation: Record<string, Record<string, number>>;
  guestLines: number;
};

/** A line the central run can pay: approved, central, priced, and not already in a batch. */
export function isPayableCentrally(l: CentralLine): boolean {
  return l.payoutMethod === "central" && l.status === "approved" && (l.amountCents ?? 0) > 0 && !l.batchId;
}

export function payeeOf(l: CentralLine): string {
  return (l.payeePersonId || l.umpireId || "").trim();
}

/** One statement per person, in name order of their id, summing the lines given. */
export function statementsByPayee(lines: CentralLine[]): PayeeStatement[] {
  const map = new Map<string, PayeeStatement>();
  for (const l of lines) {
    const id = payeeOf(l);
    if (!id) continue;
    const amt = Math.max(0, l.amountCents ?? 0);
    const cur = (l.currency || "AUD").toUpperCase();
    const s = map.get(id) ?? { payeePersonId: id, lines: 0, totals: {}, byAssociation: {}, guestLines: 0 };
    s.lines += 1;
    if (l.guest) s.guestLines += 1;
    s.totals[cur] = (s.totals[cur] ?? 0) + amt;
    const a = (s.byAssociation[l.associationId] ??= {});
    a[cur] = (a[cur] ?? 0) + amt;
    map.set(id, s);
  }
  return [...map.values()].sort((a, b) => a.payeePersonId.localeCompare(b.payeePersonId));
}

/** Grand total per currency across statements. */
export function grandTotals(statements: PayeeStatement[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of statements) for (const [c, v] of Object.entries(s.totals)) out[c] = (out[c] ?? 0) + v;
  return out;
}

/** Cents as a plain decimal for payment files: 12345 -> "123.45". */
export function centsToDecimal(cents: number): string {
  const n = Math.max(0, Math.round(cents));
  return `${Math.floor(n / 100)}.${String(n % 100).padStart(2, "0")}`;
}
