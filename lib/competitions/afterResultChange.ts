// lib/competitions/afterResultChange.ts
// One place that runs after any change that can move a ladder: a result entered, approved or corrected, a match
// cancelled or postponed, a round published. Ladders, player and team statistics are worked out from the fixtures
// themselves, so nothing is stored to patch up; what has to happen is that the short-lived read cache is dropped
// and that finals already played are checked against the new ladder.
import type { Db } from "mongodb";
import { invalidateStandingsBundleCache } from "@/lib/competitions/standingsReadCache";
import { computeSeasonCompetitionStandings } from "@/lib/competitions/standings";
import { proposeFills } from "@/lib/draw/finalsFill";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface FinalsCheck {
  /** Finals games already played whose teams no longer match what the ladder or earlier results now say. */
  conflicts: { fixtureId: string; game: number; message: string }[];
  /** Finals games not yet played that now have a different team to be filled in (an administrator confirms these). */
  refills: number;
}

export const NO_FINALS_CHECK: FinalsCheck = { conflicts: [], refills: 0 };

/** Drop cached ladders for every competition named (blank and repeated ids are ignored). */
export function refreshLadders(ids: Iterable<string | null | undefined>): number {
  const seen = new Set<string>();
  for (const id of ids) if (id && !seen.has(id)) { seen.add(id); invalidateStandingsBundleCache(id); }
  return seen.size;
}

/**
 * Drop the cached ladder for a competition and report whether a corrected result has left a played final out of step.
 * Never throws: the result is already saved, so a failed check must not fail the save.
 */
export async function afterResultChange(
  db: Db, sc: Doc,
  deps: { standings?: typeof computeSeasonCompetitionStandings } = {},
): Promise<FinalsCheck> {
  const id = String(sc.seasonCompetitionId ?? "");
  if (!id) return NO_FINALS_CHECK;
  invalidateStandingsBundleCache(id);
  try {
    const all = (await db.collection("league_fixtures").find({ seasonCompetitionId: id }).toArray()) as Doc[];
    const finals = all.filter((f) => f.matchLevel === "finals");
    if (!finals.length) return NO_FINALS_CHECK;
    const regular = all.filter((f) => f.matchLevel !== "finals");
    const requiresApproval = Boolean(sc.resultApprovalRequired);
    const done = (f: Doc) => ["cancelled", "postponed"].includes(f.status) ? f.status === "cancelled" : requiresApproval ? f.resultStatus === "approved" : f.status === "completed";
    const regularSeasonDone = regular.length > 0 && regular.every(done);
    const compute = deps.standings ?? computeSeasonCompetitionStandings;
    const ladder = (await compute({ db, seasonCompetitionId: id, ladderRules: sc.ladderRules ?? null, requiresResultApproval: requiresApproval, publishedOnly: false })).map((r) => r.teamId);
    const fills = proposeFills(finals, ladder, regularSeasonDone, requiresApproval);
    return { conflicts: fills.blocked, refills: fills.proposals.length };
  } catch (e) {
    console.error("finals check after result change failed:", e);
    return NO_FINALS_CHECK;
  }
}
