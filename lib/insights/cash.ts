// lib/insights/cash.ts
// 90-day cash forecast: money expected in from fees and payment-plan instalments, and the usual spending going out,
// week by week. It shows movement, not a bank balance: give an opening balance to see where the bank would stand.

import { daysBetween } from "@/lib/fees/plans";

export const WEEKS = 13;
export const DEFAULT_COLLECT_RATE = 0.85;
/** Overdue money is assumed to come in at half the usual rate, spread over the next four weeks. */
export const OVERDUE_FACTOR = 0.5;

export interface Owed { amountCents: number; dueDate: string; onPlan?: boolean }
export interface CashWeek { weekStart: string; inflowCents: number; outflowCents: number; netCents: number; cumulativeCents: number; balanceCents: number | null; low: boolean }
export interface CashForecast {
  today: string; weeks: CashWeek[];
  totals: { inflowCents: number; outflowCents: number; netCents: number };
  assumptions: { collectRatePct: number; weeklyCostCents: number; overdueCents: number; dueInPeriodCents: number; onPlanCents: number; openingCents: number | null };
  lowestBalanceCents: number | null; firstShortfallWeek: string | null; notes: string[];
}

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Share of what was billed that was collected, from past payments. Falls back to 85% when there is too little history. */
export function collectionRate(paidCents: number, unpaidPastDueCents: number): number {
  const total = paidCents + unpaidPastDueCents;
  if (total < 100_00) return DEFAULT_COLLECT_RATE;
  return Math.min(1, Math.max(0.5, paidCents / total));
}

export function cashForecast(o: { today: string; owed: Owed[]; yearCostsCents: number; collectRate: number; openingCents?: number | null }): CashForecast {
  const rate = o.collectRate, weeklyCost = Math.round(Math.max(0, o.yearCostsCents) / 52);
  const weeks: CashWeek[] = Array.from({ length: WEEKS }, (_, i) => ({ weekStart: addDays(o.today, i * 7), inflowCents: 0, outflowCents: weeklyCost, netCents: 0, cumulativeCents: 0, balanceCents: null, low: false }));
  let overdueCents = 0, dueInPeriod = 0, onPlan = 0;
  for (const x of o.owed) {
    if (x.amountCents <= 0) continue;
    if (x.onPlan) onPlan += x.amountCents;
    const late = daysBetween(x.dueDate, o.today);
    if (late > 0) { overdueCents += x.amountCents; for (let w = 0; w < 4; w++) weeks[w].inflowCents += (x.amountCents * rate * OVERDUE_FACTOR) / 4; continue; }
    const wk = Math.floor(-late / 7);
    if (wk < WEEKS) { weeks[wk].inflowCents += x.amountCents * rate; dueInPeriod += x.amountCents; }
  }
  const opening = o.openingCents ?? null;
  let cum = 0, inflow = 0, outflow = 0, lowest: number | null = null, first: string | null = null;
  for (const w of weeks) {
    w.inflowCents = Math.round(w.inflowCents); w.netCents = w.inflowCents - w.outflowCents; cum += w.netCents; w.cumulativeCents = cum;
    inflow += w.inflowCents; outflow += w.outflowCents;
    if (opening != null) { w.balanceCents = opening + cum; w.low = w.balanceCents < 0; if (w.low && !first) first = w.weekStart; lowest = lowest == null ? w.balanceCents : Math.min(lowest, w.balanceCents); }
  }
  const notes = ["Spending is the average of the last year's costs, spread evenly. One-off bills (a pitch deposit, a big order) are not included.", "Instalments and fees are counted at the collection rate; money already overdue is spread over the next four weeks at half that rate."];
  if (opening == null) notes.push("Add an opening bank balance to see whether any week runs short.");
  return { today: o.today, weeks, totals: { inflowCents: inflow, outflowCents: outflow, netCents: inflow - outflow }, assumptions: { collectRatePct: Math.round(rate * 1000) / 10, weeklyCostCents: weeklyCost, overdueCents, dueInPeriodCents: dueInPeriod, onPlanCents: onPlan, openingCents: opening }, lowestBalanceCents: lowest, firstShortfallWeek: first, notes };
}
