// lib/finance/reconcile.ts — match a bank statement or Stripe payout file to the payments recorded in the app. Pure.
//
// Money in (credits) is matched to a payment by the reference the payer was asked to quote, plus the amount. Failing
// that, by amount alone when exactly one waiting payment has that amount. Anything else is listed for a person to look at.

export interface StatementLine { row: number; date: string; description: string; amountCents: number }
export interface PayLike { paymentId: string; amountCents: number; status: string; reference?: string | null; description?: string; paidDate?: string | null; method?: string | null }
export type MatchHow = "reference" | "amount";
export interface Match { line: StatementLine; payment: PayLike; how: MatchHow; alreadyPaid: boolean }
export interface ReconcileResult {
  matched: Match[];
  /** Money received that no payment explains. */
  unmatchedLines: StatementLine[];
  /** Marked paid by hand in the period, but no money on the statement. */
  notOnStatement: PayLike[];
  /** Same reference, different amount. */
  amountDiffers: { line: StatementLine; payment: PayLike }[];
  ignoredDebits: number;
}

/** Splits one CSV line, honouring double quotes. */
function splitCsv(line: string): string[] {
  const out: string[] = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

export function toCents(raw: string): number | null {
  const s = raw.replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1");
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** dd/mm/yyyy, yyyy-mm-dd or d MMM yyyy to yyyy-mm-dd, else "". */
export function toDay(raw: string): string {
  const s = raw.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s);
  if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  const t = Date.parse(`${s} UTC`); return Number.isNaN(t) ? "" : new Date(t).toISOString().slice(0, 10);
}

const DATE_H = /date|posted|created|paid/i, DESC_H = /desc|narrat|detail|reference|memo|particulars|payee|statement/i, AMT_H = /^(amount|net|credit|deposit|gross|amount \(aud\))$/i, DEBIT_H = /debit|withdraw/i, CREDIT_H = /credit|deposit/i;

/** Reads a statement CSV with a header row. Needs a date, a description and an amount (or separate credit/debit columns). */
export function parseStatement(text: string): { ok: true; lines: StatementLine[] } | { ok: false; error: string } {
  const rows = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim()).map(splitCsv);
  if (rows.length < 2) return { ok: false, error: "The file needs a header row and at least one line." };
  const head = rows[0];
  const idx = (re: RegExp) => head.findIndex((h) => re.test(h));
  const dateI = idx(DATE_H);
  const descIs = head.map((h, i) => (DESC_H.test(h) ? i : -1)).filter((i) => i >= 0);
  const hasDebit = head.some((h) => DEBIT_H.test(h));
  const amtI = hasDebit ? -1 : head.findIndex((h) => AMT_H.test(h));
  const creditI = head.findIndex((h) => CREDIT_H.test(h)), debitI = head.findIndex((h) => DEBIT_H.test(h));
  if (dateI < 0 || !descIs.length || (amtI < 0 && creditI < 0)) return { ok: false, error: "Couldn't find the date, description and amount columns. The header row should name them (Date, Description, Amount)." };
  const lines: StatementLine[] = [];
  rows.slice(1, 5001).forEach((r, k) => {
    const date = toDay(r[dateI] ?? "");
    let amt: number | null;
    if (amtI >= 0) amt = toCents(r[amtI] ?? "");
    else { const cr = toCents(r[creditI] ?? "") ?? 0, db = debitI >= 0 ? toCents(r[debitI] ?? "") ?? 0 : 0; amt = cr - db; }
    if (!date || amt === null) return;
    lines.push({ row: k + 2, date, description: descIs.map((i) => r[i] ?? "").filter(Boolean).join(" ").slice(0, 200), amountCents: amt });
  });
  if (!lines.length) return { ok: false, error: "No usable lines (each needs a date and an amount)." };
  return { ok: true, lines };
}

const norm = (s: string) => s.replace(/[^A-Za-z0-9]/g, "").toUpperCase();

export function reconcile(lines: StatementLine[], payments: PayLike[]): ReconcileResult {
  const credits = lines.filter((l) => l.amountCents > 0);
  const out: ReconcileResult = { matched: [], unmatchedLines: [], notOnStatement: [], amountDiffers: [], ignoredDebits: lines.length - credits.length };
  const used = new Set<string>();
  const byRef = payments.filter((p) => p.reference).map((p) => ({ p, ref: norm(String(p.reference)) })).filter((x) => x.ref.length >= 6);
  const rest: StatementLine[] = [];

  for (const l of credits) {
    const text = norm(l.description);
    const hit = byRef.find((x) => !used.has(x.p.paymentId) && text.includes(x.ref));
    if (!hit) { rest.push(l); continue; }
    if (hit.p.amountCents !== l.amountCents) { out.amountDiffers.push({ line: l, payment: hit.p }); used.add(hit.p.paymentId); continue; }
    used.add(hit.p.paymentId);
    out.matched.push({ line: l, payment: hit.p, how: "reference", alreadyPaid: hit.p.status !== "pending" });
  }
  for (const l of rest) {
    const cands = payments.filter((p) => !used.has(p.paymentId) && p.status === "pending" && p.amountCents === l.amountCents);
    if (cands.length === 1 && rest.filter((x) => x.amountCents === l.amountCents).length === 1) { used.add(cands[0].paymentId); out.matched.push({ line: l, payment: cands[0], how: "amount", alreadyPaid: false }); }
    else out.unmatchedLines.push(l);
  }
  // Hand-confirmed payments (cash, PayID, transfer) dated inside the statement's range with nothing to show for them.
  const days = credits.map((l) => l.date).sort();
  if (days.length) {
    out.notOnStatement = payments.filter((p) => p.status === "paid" && p.method && ["payid", "transfer"].includes(String(p.method)) && p.paidDate && p.paidDate.slice(0, 10) >= days[0] && p.paidDate.slice(0, 10) <= days[days.length - 1] && !used.has(p.paymentId));
  }
  return out;
}
