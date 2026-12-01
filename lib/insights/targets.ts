// lib/insights/targets.ts
// Growth targets for participation. There is no outside population figure: the starting point is the organisation's own
// count in a chosen season, and each group is expected to grow every year by 3% (target), 5% (above target) or
// 10% (stretch), compounding. Groups: males, females, junior boys, junior girls, and everyone. Juniors are under 18.

import type { Split } from "@/lib/insights/counts";

export const RATES = { target: 0.03, above: 0.05, stretch: 0.1 } as const;
export const JUNIOR_AGE_GROUPS = ["Under 6", "Under 8", "Under 10", "Under 12", "Under 14", "Under 16", "Under 18"];
export const GROUPS = ["male", "female", "juniorBoys", "juniorGirls", "total"] as const;
export type Group = (typeof GROUPS)[number];
export const GROUP_LABEL: Record<Group, string> = { male: "Males", female: "Females", juniorBoys: "Junior boys", juniorGirls: "Junior girls", total: "Everyone" };
export type Baseline = { season: string; counts: Record<Group, number>; lockedAt?: string; lockedBy?: string };

/** The five headline counts from a season's split of players. */
export function groupCounts(s: Split): Record<Group, number> {
  const juniors = (g: "Female" | "Male") => JUNIOR_AGE_GROUPS.reduce((n, a) => n + (s.byGenderAge[a]?.[g] ?? 0), 0);
  return { male: s.byGender.Male, female: s.byGender.Female, juniorBoys: juniors("Male"), juniorGirls: juniors("Female"), total: s.total };
}

/** Whole players, rounded up: a target of 103.2 players means 104. */
export const levelAt = (base: number, rate: number, years: number) => Math.ceil(base * Math.pow(1 + rate, Math.max(0, years)) - 1e-9);

export type Status = "baseline" | "below" | "target" | "above" | "stretch";
export const STATUS_LABEL: Record<Status, string> = { baseline: "Starting point", below: "Below target", target: "On target", above: "Above target", stretch: "Stretch reached" };

export interface Line {
  group: Group; label: string; baseline: number; actual: number; target: number; above: number; stretch: number;
  /** Change since the starting point. */
  changePct: number | null; status: Status;
  /** Players needed to reach each level this season. */
  toTarget: number; toAbove: number; toStretch: number;
}
export interface Future { season: string; target: Record<Group, number>; above: Record<Group, number>; stretch: Record<Group, number> }
export interface TargetsReport { baselineSeason: string; baselineLocked: boolean; season: string; years: number; lines: Line[]; future: Future[]; history: { season: string; counts: Record<Group, number> }[] }

export function statusOf(actual: number, base: number, years: number): Status {
  if (years <= 0) return "baseline";
  if (actual >= levelAt(base, RATES.stretch, years)) return "stretch";
  if (actual >= levelAt(base, RATES.above, years)) return "above";
  if (actual >= levelAt(base, RATES.target, years)) return "target";
  return "below";
}

export function targetsReport(o: { history: { season: string; counts: Record<Group, number> }[]; baseline?: Baseline | null; season: string; ahead?: number }): TargetsReport {
  const hist = [...o.history].sort((a, b) => a.season.localeCompare(b.season));
  const locked = !!o.baseline;
  const base: Baseline = o.baseline ?? { season: o.season, counts: hist.find((h) => h.season === o.season)?.counts ?? { male: 0, female: 0, juniorBoys: 0, juniorGirls: 0, total: 0 } };
  const years = Number(o.season) - Number(base.season);
  const actualCounts = hist.find((h) => h.season === o.season)?.counts ?? { male: 0, female: 0, juniorBoys: 0, juniorGirls: 0, total: 0 };
  const lines: Line[] = GROUPS.map((g) => {
    const b = base.counts[g], a = actualCounts[g];
    const t = levelAt(b, RATES.target, years), ab = levelAt(b, RATES.above, years), st = levelAt(b, RATES.stretch, years);
    return { group: g, label: GROUP_LABEL[g], baseline: b, actual: a, target: t, above: ab, stretch: st, changePct: b > 0 ? Math.round(((a - b) / b) * 1000) / 10 : null, status: statusOf(a, b, years), toTarget: Math.max(0, t - a), toAbove: Math.max(0, ab - a), toStretch: Math.max(0, st - a) };
  });
  const future: Future[] = Array.from({ length: o.ahead ?? 3 }, (_, i) => {
    const y = years + i + 1;
    const mk = (r: number) => Object.fromEntries(GROUPS.map((g) => [g, levelAt(base.counts[g], r, y)])) as Record<Group, number>;
    return { season: String(Number(o.season) + i + 1), target: mk(RATES.target), above: mk(RATES.above), stretch: mk(RATES.stretch) };
  });
  return { baselineSeason: base.season, baselineLocked: locked, season: o.season, years, lines, future, history: hist };
}
