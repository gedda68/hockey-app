// lib/finance/books.ts — the pure rules for a club's or association's books: categories, GST, financial years,
// the profit-and-loss against budget, the BAS summary and the Xero import file. No database in here.
//
// Cash basis: money counts on the day it was paid. Amounts are whole cents. The report is shown excluding GST (net),
// with GST collected and GST paid shown separately, which is how a BAS is prepared.

export type Direction = "income" | "expense";
export type GstCode = "GST" | "FRE"; // GST = the amount includes 10% GST; FRE = GST-free or not subject to GST

export interface Category { id: string; label: string; direction: Direction; xero?: string }

export const CATEGORIES: Category[] = [
  { id: "inc-registration", label: "Registration fees", direction: "income", xero: "200" },
  { id: "inc-nomination", label: "Nomination fees", direction: "income", xero: "200" },
  { id: "inc-tournament", label: "Tournament entry fees", direction: "income", xero: "200" },
  { id: "inc-sponsorship", label: "Sponsorship", direction: "income", xero: "210" },
  { id: "inc-grants", label: "Grants", direction: "income", xero: "220" },
  { id: "inc-fundraising", label: "Fundraising", direction: "income", xero: "230" },
  { id: "inc-canteen", label: "Canteen and bar", direction: "income", xero: "240" },
  { id: "inc-merchandise", label: "Merchandise", direction: "income", xero: "250" },
  { id: "inc-uniform", label: "Playing Uniform", direction: "income", xero: "255" },
  { id: "inc-hire", label: "Venue and equipment hire", direction: "income", xero: "260" },
  { id: "inc-affiliation", label: "Affiliation fees", direction: "income", xero: "280" },
  { id: "inc-competition", label: "Competition entry fees", direction: "income", xero: "285" },
  { id: "inc-fines", label: "Fines and penalties", direction: "income", xero: "275" },
  { id: "inc-other", label: "Other income", direction: "income", xero: "270" },
  { id: "exp-umpires", label: "Umpires", direction: "expense", xero: "400" },
  { id: "exp-tournament-officials", label: "Tournament official costs", direction: "expense", xero: "405" },
  { id: "exp-fines", label: "Fines and penalties paid", direction: "expense", xero: "415" },
  { id: "exp-affiliation", label: "Affiliation and association fees", direction: "expense", xero: "410" },
  { id: "exp-venue", label: "Venue and pitch hire", direction: "expense", xero: "420" },
  { id: "exp-equipment", label: "Equipment", direction: "expense", xero: "430" },
  { id: "exp-uniforms", label: "Uniforms", direction: "expense", xero: "440" },
  { id: "exp-coaching", label: "Coaching and training", direction: "expense", xero: "450" },
  { id: "exp-insurance", label: "Insurance", direction: "expense", xero: "460" },
  { id: "exp-travel", label: "Travel", direction: "expense", xero: "470" },
  { id: "exp-merchandise", label: "Merchandise purchases", direction: "expense", xero: "480" },
  { id: "exp-admin", label: "Administration", direction: "expense", xero: "490" },
  { id: "exp-other", label: "Other expenses", direction: "expense", xero: "499" },
];
export const categoryById = (id: string): Category | undefined => CATEGORIES.find((c) => c.id === id);

/** Every transaction, whatever it came from, in one shape. */
export interface Row {
  id: string;
  date: string; // YYYY-MM-DD
  direction: Direction;
  categoryId: string;
  description: string;
  payee?: string;
  grossCents: number;
  gstCents: number;
  source: "fee_payment" | "ledger" | "manual";
  reference?: string;
  /** The team an entry is for (set by hand on manual entries), so cost per grade can be worked out. */
  teamId?: string;
}

export const GST_RATE_DIVISOR = 11; // GST is 1/11 of a GST-inclusive amount
export const gstOf = (grossCents: number, code: GstCode): number => (code === "GST" ? Math.round(grossCents / GST_RATE_DIVISOR) : 0);
export const netOf = (r: Pick<Row, "grossCents" | "gstCents">): number => r.grossCents - r.gstCents;

// ── Financial years (Australia: 1 July to 30 June) ───────────────────────────

/** The financial year a date falls in, named by the year it ends: 2025-09-01 → 2026. */
export function financialYear(date: string): number {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  return m >= 7 ? y + 1 : y;
}
export const yearRange = (fy: number): { from: string; to: string } => ({ from: `${fy - 1}-07-01`, to: `${fy}-06-30` });
export const yearLabel = (fy: number): string => `1 Jul ${fy - 1} to 30 Jun ${fy}`;
/** BAS quarter within a financial year: 1 = Jul-Sep ... 4 = Apr-Jun. */
export function quarterOf(date: string): 1 | 2 | 3 | 4 {
  const m = Number(date.slice(5, 7));
  return (m >= 7 ? Math.ceil((m - 6) / 3) : Math.ceil((m + 6) / 3)) as 1 | 2 | 3 | 4;
}

// ── Manual entries ───────────────────────────────────────────────────────────

const MAX_CENTS = 1_000_000_000; // $10 million
export interface NewEntry { direction: Direction; date: string; amount: number; gst: GstCode; categoryId: string; description: string; payee?: string; reference?: string; teamId?: string }
export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

export function validEntry(b: Record<string, unknown>): Checked<{ direction: Direction; date: string; grossCents: number; gst: GstCode; categoryId: string; description: string; payee?: string; reference?: string; teamId?: string }> {
  const direction = b.direction === "income" || b.direction === "expense" ? b.direction : null;
  if (!direction) return { ok: false, error: "Choose income or expense." };
  const date = typeof b.date === "string" ? b.date.slice(0, 10) : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return { ok: false, error: "Enter the date." };
  const amount = Number(b.amount);
  const grossCents = Math.round(amount * 100);
  if (!Number.isFinite(amount) || grossCents <= 0) return { ok: false, error: "The amount must be more than zero." };
  if (grossCents > MAX_CENTS) return { ok: false, error: "That amount is too large." };
  const gst: GstCode | null = b.gst === "GST" || b.gst === "FRE" ? b.gst : null;
  if (!gst) return { ok: false, error: "Say whether the amount includes GST." };
  const cat = typeof b.categoryId === "string" ? categoryById(b.categoryId) : undefined;
  if (!cat || cat.direction !== direction) return { ok: false, error: "Choose a category that matches." };
  const description = String(b.description ?? "").trim();
  if (!description || description.length > 200) return { ok: false, error: "Describe it in up to 200 characters." };
  const payee = String(b.payee ?? "").trim().slice(0, 100) || undefined;
  const reference = String(b.reference ?? "").trim().slice(0, 100) || undefined;
  const teamId = direction === "expense" ? String(b.teamId ?? "").trim().slice(0, 64) || undefined : undefined;
  return { ok: true, value: { direction, date, grossCents, gst, categoryId: cat.id, description, payee, reference, teamId } };
}

// ── Turning existing records into rows ───────────────────────────────────────

const dateOnly = (v: unknown): string => {
  const d = v instanceof Date ? v : new Date(String(v ?? ""));
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};

function paymentCategory(type: string | undefined): string {
  const t = (type ?? "").toLowerCase();
  if (t.includes("nominat")) return "inc-nomination";
  if (t.includes("tournament")) return "inc-tournament";
  return "inc-registration";
}

type PaymentLike = { paymentId?: string; status?: string; paidDate?: unknown; refundedAt?: unknown; refundAmountCents?: number; amount?: number; clubId?: string; owningAssociationId?: string; lineItems?: { type?: string; name?: string; amount?: number; gstIncluded?: boolean; associationId?: string; categoryId?: string }[]; description?: string };

/**
 * Paid fee payments as income. A club's books get the lines that are the club's own; an association's books get the lines
 * addressed to it. Amounts in payments are dollars.
 */
export function rowsFromPayments(payments: PaymentLike[], scope: { type: "club" | "association"; id: string }): Row[] {
  const out: Row[] = [];
  for (const p of payments) {
    if (p.status !== "paid" && p.status !== "refunded" && p.status !== "partially_refunded") continue;
    const date = dateOnly(p.paidDate);
    if (!date) continue;
    const refundDate = dateOnly(p.refundedAt), refundCents = Math.round(p.refundAmountCents ?? 0);
    const paymentTotal = Math.round((p.amount ?? 0) * 100);
    const lines = p.lineItems?.length ? p.lineItems : [{ type: "registration", name: p.description ?? "Payment", amount: p.amount ?? 0, gstIncluded: true }];
    lines.forEach((l, i) => {
      const toAssoc = l.type === "association";
      if (scope.type === "club" ? toAssoc || (p.clubId && p.clubId !== scope.id) : !(toAssoc && l.associationId === scope.id)) return;
      const grossCents = Math.round((l.amount ?? 0) * 100);
      if (grossCents <= 0) return;
      const categoryId = categoryById(l.categoryId ?? "")?.direction === "income" ? (l.categoryId as string) : paymentCategory(l.type);
      const code = l.gstIncluded === false ? "FRE" : "GST";
      out.push({ id: `pay-${p.paymentId ?? "x"}-${i}`, date, direction: "income", categoryId, description: l.name || "Fee payment", grossCents, gstCents: gstOf(grossCents, code), source: "fee_payment", reference: p.paymentId });
      // A refund is its own negative line on the day it was made, so a closed period isn't rewritten.
      if (refundDate && refundCents > 0 && paymentTotal > 0) {
        const back = Math.round((grossCents * Math.min(refundCents, paymentTotal)) / paymentTotal);
        if (back > 0) out.push({ id: `ref-${p.paymentId ?? "x"}-${i}`, date: refundDate, direction: "income", categoryId, description: `Refund: ${l.name || "Fee payment"}`, grossCents: -back, gstCents: -gstOf(back, code), source: "fee_payment", reference: p.paymentId });
      }
    });
  }
  return out;
}

type LedgerLike = { entryId?: string; status?: string; date?: unknown; amountCents?: number; gstIncluded?: boolean; gstAmountCents?: number; categoryName?: string; source?: string; description?: string; payeeLabel?: string; referenceId?: string };

/** The older expense ledger (umpire pay and manual association expenses). Voided and reversed entries are left out. */
export function rowsFromLedger(entries: LedgerLike[]): Row[] {
  const out: Row[] = [];
  for (const e of entries) {
    if (e.status && e.status !== "paid") continue;
    const date = dateOnly(e.date);
    const grossCents = Math.round(e.amountCents ?? 0);
    if (!date || grossCents <= 0) continue;
    const gstCents = e.gstAmountCents ? Math.round(e.gstAmountCents) : e.gstIncluded ? gstOf(grossCents, "GST") : 0;
    const categoryId = e.source === "umpire_honorarium" || /umpire/i.test(e.categoryName ?? "") ? "exp-umpires" : "exp-other";
    out.push({ id: `led-${e.entryId ?? date}`, date, direction: "expense", categoryId, description: e.description || e.categoryName || "Expense", payee: e.payeeLabel, grossCents, gstCents, source: "ledger", reference: e.referenceId });
  }
  return out;
}

type EntryDoc = { entryId: string; status?: string; direction: Direction; date: string; grossCents: number; gst: GstCode; categoryId: string; description: string; payee?: string; reference?: string; teamId?: string };
export function rowsFromManual(entries: EntryDoc[]): Row[] {
  return entries.filter((e) => e.status !== "voided" && e.status !== "pending") /* an unpaid fine is not cash yet */.map((e) => ({ id: e.entryId, date: e.date, direction: e.direction, categoryId: e.categoryId, description: e.description, payee: e.payee, grossCents: e.grossCents, gstCents: gstOf(e.grossCents, e.gst), source: "manual" as const, reference: e.reference, ...(e.teamId ? { teamId: e.teamId } : {}) }));
}

export const inYear = (rows: Row[], fy: number): Row[] => { const { from, to } = yearRange(fy); return rows.filter((r) => r.date >= from && r.date <= to); };

// ── Reports ──────────────────────────────────────────────────────────────────

export interface BudgetLine { categoryId: string; amountCents: number } // net, excluding GST, for the whole year
export interface PlLine { categoryId: string; label: string; actualCents: number; budgetCents: number; varianceCents: number }
export interface Report {
  income: PlLine[]; expenses: PlLine[];
  totals: { incomeCents: number; expenseCents: number; resultCents: number; budgetIncomeCents: number; budgetExpenseCents: number; budgetResultCents: number };
  gst: { collectedCents: number; paidCents: number; payableCents: number };
}

export function profitAndLoss(rows: Row[], budget: BudgetLine[] = []): Report {
  const actual = new Map<string, number>();
  let collected = 0, paid = 0;
  for (const r of rows) {
    actual.set(r.categoryId, (actual.get(r.categoryId) ?? 0) + netOf(r));
    if (r.direction === "income") collected += r.gstCents; else paid += r.gstCents;
  }
  const bud = new Map(budget.map((b) => [b.categoryId, b.amountCents]));
  // Variance reads "better or worse than budget": income above budget is good, expenses above budget are bad.
  const line = (c: Category): PlLine => { const a = actual.get(c.id) ?? 0, b = bud.get(c.id) ?? 0; return { categoryId: c.id, label: c.label, actualCents: a, budgetCents: b, varianceCents: c.direction === "income" ? a - b : b - a }; };
  const keep = (l: PlLine) => l.actualCents !== 0 || l.budgetCents !== 0;
  const income = CATEGORIES.filter((c) => c.direction === "income").map(line).filter(keep);
  const expenses = CATEGORIES.filter((c) => c.direction === "expense").map(line).filter(keep);
  const sum = (ls: PlLine[], k: "actualCents" | "budgetCents") => ls.reduce((s, l) => s + l[k], 0);
  const incomeCents = sum(income, "actualCents"), expenseCents = sum(expenses, "actualCents");
  const budgetIncomeCents = sum(income, "budgetCents"), budgetExpenseCents = sum(expenses, "budgetCents");
  return { income, expenses, totals: { incomeCents, expenseCents, resultCents: incomeCents - expenseCents, budgetIncomeCents, budgetExpenseCents, budgetResultCents: budgetIncomeCents - budgetExpenseCents }, gst: { collectedCents: collected, paidCents: paid, payableCents: collected - paid } };
}

export interface BasQuarter { quarter: 1 | 2 | 3 | 4; label: string; g1SalesCents: number; gstCollectedCents: number; g11PurchasesCents: number; gstPaidCents: number; netPayableCents: number }
const QUARTER_LABELS = ["Jul to Sep", "Oct to Dec", "Jan to Mar", "Apr to Jun"];

/** BAS-style figures per quarter: G1 total sales (GST-inclusive), 1A GST on sales, G11 purchases, 1B GST on purchases. */
export function basSummary(rows: Row[]): BasQuarter[] {
  return ([1, 2, 3, 4] as const).map((q) => {
    const rs = rows.filter((r) => quarterOf(r.date) === q);
    const inc = rs.filter((r) => r.direction === "income"), exp = rs.filter((r) => r.direction === "expense");
    const sum = (a: Row[], f: (r: Row) => number) => a.reduce((s, r) => s + f(r), 0);
    const gstCollectedCents = sum(inc, (r) => r.gstCents), gstPaidCents = sum(exp, (r) => r.gstCents);
    return { quarter: q, label: QUARTER_LABELS[q - 1], g1SalesCents: sum(inc, (r) => r.grossCents), gstCollectedCents, g11PurchasesCents: sum(exp, (r) => r.grossCents), gstPaidCents, netPayableCents: gstCollectedCents - gstPaidCents };
  });
}

// ── CSV ──────────────────────────────────────────────────────────────────────

/** Quotes a cell, and stops spreadsheets running a cell that starts like a formula. */
export function csvCell(v: string | number): string {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s) && typeof v === "string") s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const dollars = (c: number) => (c / 100).toFixed(2);

/** A bank-statement file Xero can import (Accounting, Bank accounts, Import a statement): money in is positive, money out negative. */
export function xeroStatementCsv(rows: Row[]): string {
  const lines = ["*Date,*Amount,Payee,Description,Reference"];
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    const signed = r.direction === "income" ? r.grossCents : -r.grossCents;
    const cat = categoryById(r.categoryId);
    lines.push([dmy(r.date), dollars(signed), csvCell(r.payee ?? ""), csvCell(`${r.description}${cat ? ` [${cat.label}]` : ""}`), csvCell(r.reference ?? "")].join(","));
  }
  return `${lines.join("\n")}\n`;
}

/** Everything, with the GST split and the category, for a treasurer or accountant who wants more than Xero needs. */
export function transactionsCsv(rows: Row[]): string {
  const lines = ["Date,Type,Category,Xero account,Description,Payee,Reference,Gross,GST,Net,Source"];
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    const c = categoryById(r.categoryId);
    lines.push([dmy(r.date), r.direction, csvCell(c?.label ?? r.categoryId), c?.xero ?? "", csvCell(r.description), csvCell(r.payee ?? ""), csvCell(r.reference ?? ""), dollars(r.grossCents), dollars(r.gstCents), dollars(netOf(r)), r.source].join(","));
  }
  return `${lines.join("\n")}\n`;
}

/** Budget lines as stored: keep only known categories, whole non-negative dollars-and-cents. */
export function cleanBudget(lines: unknown): BudgetLine[] {
  if (!Array.isArray(lines)) return [];
  const seen = new Set<string>();
  const out: BudgetLine[] = [];
  for (const l of lines as Record<string, unknown>[]) {
    const id = String(l?.categoryId ?? "");
    const cents = Math.round(Number(l?.amountCents));
    if (!categoryById(id) || seen.has(id) || !Number.isFinite(cents) || cents < 0 || cents > MAX_CENTS) continue;
    seen.add(id);
    if (cents > 0) out.push({ categoryId: id, amountCents: cents });
  }
  return out;
}
