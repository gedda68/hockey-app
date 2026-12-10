// lib/insights/money.ts
// Money by purpose: what actually funds the organisation and what it is spent on, and the cost per player.
// Built from the same rows as the books, so the two always agree.

import { CATEGORIES, netOf, type Row } from "@/lib/finance/books";

export type Purpose = "Registration and fees" | "Shop, canteen and hire" | "Sponsors, grants and fundraising" | "Other income";
const PURPOSE: Record<string, Purpose> = {
  "inc-registration": "Registration and fees", "inc-nomination": "Registration and fees", "inc-tournament": "Registration and fees",
  "inc-merchandise": "Shop, canteen and hire", "inc-canteen": "Shop, canteen and hire", "inc-hire": "Shop, canteen and hire",
  "inc-sponsorship": "Sponsors, grants and fundraising", "inc-grants": "Sponsors, grants and fundraising", "inc-fundraising": "Sponsors, grants and fundraising",
};
export const PURPOSES: Purpose[] = ["Registration and fees", "Shop, canteen and hire", "Sponsors, grants and fundraising", "Other income"];

export interface Slice { id: string; label: string; cents: number; sharePct: number }
export interface TeamCostRow { teamId: string; name: string; players: number; taggedCents: number; sharedCents: number; totalCents: number; costPerPlayerCents: number | null; feeIncomeCents: number | null; resultCents: number | null }
export interface TeamCostReport { rows: TeamCostRow[]; untaggedCents: number; taggedCents: number; feePerPlayerCents: number | null; notes: string[] }

/**
 * Cost per team: spending tagged to a team, plus a share of everything untagged in proportion to its players.
 * Fee income per team is estimated from the average fee per player, since fees are not recorded by team.
 */
export function teamCostReport(rows: Row[], teams: { teamId: string; name: string; players: number }[], o: { feeIncomeCents: number; players: number }): TeamCostReport {
  const tagged = new Map<string, number>();
  let untagged = 0;
  for (const r of rows) {
    if (r.direction !== "expense") continue;
    if (r.teamId) tagged.set(r.teamId, (tagged.get(r.teamId) ?? 0) + netOf(r)); else untagged += netOf(r);
  }
  const totalPlayers = teams.reduce((s, t) => s + t.players, 0);
  const feePer = o.players > 0 ? Math.round(o.feeIncomeCents / o.players) : null;
  const out: TeamCostRow[] = teams.map((t) => {
    const taggedCents = tagged.get(t.teamId) ?? 0;
    const sharedCents = totalPlayers > 0 ? Math.round((untagged * t.players) / totalPlayers) : 0;
    const totalCents = taggedCents + sharedCents;
    const feeIncomeCents = feePer != null ? feePer * t.players : null;
    return { teamId: t.teamId, name: t.name, players: t.players, taggedCents, sharedCents, totalCents, costPerPlayerCents: t.players > 0 ? Math.round(totalCents / t.players) : null, feeIncomeCents, resultCents: feeIncomeCents != null ? feeIncomeCents - totalCents : null };
  }).filter((r) => r.players > 0 || r.taggedCents > 0).sort((a, b) => b.totalCents - a.totalCents);
  const taggedTotal = [...tagged.values()].reduce((a, b) => a + b, 0);
  return { rows: out, untaggedCents: untagged, taggedCents: taggedTotal, feePerPlayerCents: feePer, notes: ["Spending tagged to a team counts in full; untagged spending is shared by number of players.", "Fee income per team is estimated from the average fee per player.", "Players are those who played for the team in the financial year."] };
}

export interface MoneyReport {
  incomeCents: number; expenseCents: number; resultCents: number;
  incomeByPurpose: Slice[];
  income: Slice[];
  expenses: Slice[];
  /** Biggest single source as a share of income: above 60% means the organisation leans on one source. */
  topSourcePct: number;
  perPlayer: { players: number; teams: number; incomeCents: number | null; costCents: number | null; resultCents: number | null; feeIncomeCents: number | null; costPerTeamCents: number | null } ;
  /** Whether the money covers the cost of playing: fees collected per player against cost per player. */
  feesCoverCostPct: number | null;
  /** Cost per team (clubs only, when line-ups exist). */
  teamCosts?: TeamCostReport;
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
const slices = (m: Map<string, number>, label: (id: string) => string, total: number): Slice[] => [...m].filter(([, c]) => c !== 0).map(([id, cents]) => ({ id, label: label(id), cents, sharePct: pct(cents, total) })).sort((a, b) => b.cents - a.cents);

export function moneyReport(rows: Row[], o: { players?: number; teams?: number } = {}): MoneyReport {
  const inc = new Map<string, number>(), exp = new Map<string, number>(), purpose = new Map<string, number>();
  for (const r of rows) {
    const n = netOf(r);
    if (r.direction === "income") { inc.set(r.categoryId, (inc.get(r.categoryId) ?? 0) + n); const p = PURPOSE[r.categoryId] ?? "Other income"; purpose.set(p, (purpose.get(p) ?? 0) + n); }
    else exp.set(r.categoryId, (exp.get(r.categoryId) ?? 0) + n);
  }
  const incomeCents = [...inc.values()].reduce((a, b) => a + b, 0), expenseCents = [...exp.values()].reduce((a, b) => a + b, 0);
  const label = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? id;
  const income = slices(inc, label, incomeCents);
  const players = o.players ?? 0, teams = o.teams ?? 0;
  const per = (c: number, n: number) => (n > 0 ? Math.round(c / n) : null);
  const feeIncome = [...inc].filter(([id]) => PURPOSE[id] === "Registration and fees").reduce((a, [, c]) => a + c, 0);
  const costPerPlayer = per(expenseCents, players);
  return {
    incomeCents, expenseCents, resultCents: incomeCents - expenseCents,
    incomeByPurpose: PURPOSES.map((p) => ({ id: p, label: p, cents: purpose.get(p) ?? 0, sharePct: pct(purpose.get(p) ?? 0, incomeCents) })).filter((s) => s.cents !== 0),
    income, expenses: slices(exp, label, expenseCents),
    topSourcePct: income[0]?.sharePct ?? 0,
    perPlayer: { players, teams, incomeCents: per(incomeCents, players), costCents: costPerPlayer, resultCents: per(incomeCents - expenseCents, players), feeIncomeCents: per(feeIncome, players), costPerTeamCents: per(expenseCents, teams) },
    feesCoverCostPct: costPerPlayer && players ? pct(feeIncome / players, costPerPlayer) : null,
  };
}
