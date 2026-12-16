// lib/season/ageMoves.ts
// Age moves at rollover: which next-season team each junior player belongs in once the new season's ages apply.
// Pure: the route loads teams and members, this decides. Age is the hockey convention, season year minus birth year.
import { ageInRange, calcAgeForSeason, getEligibilityRange } from "@/types/nominations";

/** "Under 14 Boys", "U14", "u-14" → "Under 14"; "Masters 40"/"O40" → "Masters 40"; "Open"/"Senior" → "Open". Null when it isn't an age team. */
export function ageGroupFromName(...names: (string | null | undefined)[]): string | null {
  for (const raw of names) {
    const n = String(raw ?? "");
    const u = n.match(/\b(?:under|u)[\s-]?(\d{1,2})\b/i);
    if (u) return `Under ${Number(u[1])}`;
    const m = n.match(/\bmasters?\s*(?:o|over)?[\s-]?(\d{2})s?\b|\b(?:o|over)[\s-]?(\d{2})\b/i);
    if (m) return `Masters ${Number(m[1] ?? m[2])}`;
    if (/\bopens?\b|\bseniors?\b/i.test(n)) return "Open";
  }
  return null;
}

const juniorNumber = (g: string) => { const m = g.match(/^Under (\d+)$/); return m ? Number(m[1]) : null; };

/** The groups a junior can move through, youngest first, ending in Open when the association has an Open team. */
export function groupLadder(groups: Iterable<string>): string[] {
  const set = new Set(groups);
  const juniors = [...set].filter((g) => juniorNumber(g) !== null).sort((a, b) => juniorNumber(a)! - juniorNumber(b)!);
  return set.has("Open") ? [...juniors, "Open"] : juniors;
}

export type MoveKind = "stays" | "moves" | "ages-out" | "too-young" | "no-date" | "not-covered";
export interface AgeMove { kind: MoveKind; fromGroup: string; toGroup: string | null; age: number | null }

/**
 * Where a player goes next season. Still eligible for their group → stays. Otherwise the youngest higher group they are eligible
 * for (a player who is too old for every group on offer is "ages-out"; one too young for their own group is "too-young").
 * Masters and groups we can't read are "not-covered": they are never moved by this.
 */
export function planAgeMove(dateOfBirth: string | null | undefined, fromGroup: string, toSeason: number, ladder: string[]): AgeMove {
  const base = { fromGroup, toGroup: null as string | null };
  const own = getEligibilityRange(fromGroup);
  if (!own || !(juniorNumber(fromGroup) !== null)) return { ...base, kind: "not-covered", age: null };
  if (!dateOfBirth || Number.isNaN(new Date(dateOfBirth).getTime())) return { ...base, kind: "no-date", age: null };
  const age = calcAgeForSeason(dateOfBirth, toSeason);
  if (ageInRange(age, own)) return { ...base, kind: "stays", toGroup: fromGroup, age };
  if (age < own.minAge) return { ...base, kind: "too-young", age };
  const from = ladder.indexOf(fromGroup);
  for (const g of ladder.slice(from + 1)) {
    const r = getEligibilityRange(g);
    if (r && ageInRange(age, r)) return { ...base, kind: "moves", toGroup: g, age };
  }
  return { ...base, kind: "ages-out", age };
}
