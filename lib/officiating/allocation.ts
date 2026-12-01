// lib/officiating/allocation.ts
// Suggested allocation: workload checks and a ranking of officials for one slot.
// Pure: facts in, verdict and order out. Credentials and conflicts come from suitability.ts and
// umpireCoiAndAvailability.ts; this adds how busy each official already is and who to try first.

export const MAX_SAME_DAY = 3;
export const MAX_PER_WEEK = 6;
export const MIN_REST_MINUTES = 90;

export interface AssignedGame { start: string }

export type WorkloadCode = "TOO_CLOSE" | "DAY_FULL" | "WEEK_FULL";
export interface WorkloadIssue { code: WorkloadCode; severity: "warn"; message: string }

const DAY = 86400000;
const dayKey = (d: Date, tzOffsetMin: number) => new Date(d.getTime() + tzOffsetMin * 60000).toISOString().slice(0, 10);

/**
 * How loaded is this official around the proposed start? Warnings only: the allocator may know better.
 * `games` are the official's other assignments (any date); only those within 7 days matter.
 * `tzOffsetMin` makes "same day" the local day (Brisbane is +600).
 */
export function workloadIssues(games: AssignedGame[], proposedStart: string | null | undefined, tzOffsetMin = 600): WorkloadIssue[] {
  if (!proposedStart) return [];
  const at = new Date(proposedStart);
  if (Number.isNaN(at.getTime())) return [];
  const others = games.map((g) => new Date(g.start)).filter((d) => !Number.isNaN(d.getTime()));
  const issues: WorkloadIssue[] = [];

  const near = others.filter((d) => Math.abs(d.getTime() - at.getTime()) < MIN_REST_MINUTES * 60000);
  if (near.length) issues.push({ code: "TOO_CLOSE", severity: "warn", message: `Another game starts within ${MIN_REST_MINUTES} minutes` });

  const same = others.filter((d) => dayKey(d, tzOffsetMin) === dayKey(at, tzOffsetMin)).length;
  if (same + 1 > MAX_SAME_DAY) issues.push({ code: "DAY_FULL", severity: "warn", message: `Would be game ${same + 1} that day (usual limit ${MAX_SAME_DAY})` });

  const week = others.filter((d) => Math.abs(d.getTime() - at.getTime()) < 3.5 * DAY).length;
  if (week + 1 > MAX_PER_WEEK) issues.push({ code: "WEEK_FULL", severity: "warn", message: `Would be game ${week + 1} in a week (usual limit ${MAX_PER_WEEK})` });
  return issues;
}

export interface Candidate {
  id: string;
  /** From COI and availability: any blocking issue puts them last. */
  blocked: boolean;
  coiWarnings: number;
  /** "suitable" | "warning" | "blocked" from evaluateSuitability. */
  suitability: "suitable" | "warning" | "blocked";
  /** Rank of the highest current credential and the rank the slot needs (0 = none). */
  heldRank: number;
  minRank: number;
  workload: WorkloadIssue[];
  /** Games already assigned in the season so far: spreads games around. */
  gamesThisSeason: number;
  /** "available" | "limited" | ... from the register. */
  allocationAvailability?: string;
}

export interface Ranked extends Candidate { score: number; tier: "recommended" | "possible" | "avoid" | "blocked" }

/**
 * Higher score = try first. Blocked and unsuitable people sink; then fewest warnings, a level that
 * fits the game without wasting the top officials on junior games, and the lightest workload.
 */
export function rankCandidates(cs: Candidate[]): Ranked[] {
  const ranked = cs.map((c): Ranked => {
    if (c.blocked || c.suitability === "blocked") return { ...c, score: -1000, tier: "blocked" };
    let score = 100;
    score -= c.coiWarnings * 15;
    if (c.suitability === "warning") score -= 25;
    score -= c.workload.length * 20;
    if (c.allocationAvailability && c.allocationAvailability !== "available") score -= 30;
    // Best fit: at or just above the required level. Far above is a waste; unknown level is a gamble.
    if (c.minRank > 0) score -= Math.min(20, Math.max(0, c.heldRank - c.minRank) * 5);
    score -= Math.min(30, c.gamesThisSeason * 1.5);
    const tier: Ranked["tier"] = score >= 70 ? "recommended" : score >= 30 ? "possible" : "avoid";
    return { ...c, score: Math.round(score), tier };
  });
  return ranked.sort((a, b) => b.score - a.score || a.gamesThisSeason - b.gamesThisSeason || a.id.localeCompare(b.id));
}
