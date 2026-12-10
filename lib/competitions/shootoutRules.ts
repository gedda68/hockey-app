// lib/competitions/shootoutRules.ts
// Finals shootout: who shoots when, when it is decided, and who may shoot.
//
//  Field hockey: 5 shooters a side. Indoor hockey: 3 a side (or the number the competition sets). Same for every final:
//  cross-over, quarter-final, semi-final, preliminary, qualifying, grand final and any other.
//  First round: the shooters of each side alternate; most goals wins. Early finish once one side can no longer be caught.
//  If level after that: sudden death, one for one. A pair at a time, with players who haven't shot yet, until a pair
//         separates the teams (one scores, the other doesn't). The team that started the first round starts the first
//         pair, then the starter alternates each pair.
// Pure: no database.

export type Discipline = "field" | "indoor";
/** Shooters a side: a number the competition sets, else 3 indoor / 5 field. */
export const shootersPerSide = (d: Discipline | string | number | null | undefined): number => (typeof d === "number" && Number.isInteger(d) && d >= 1 && d <= 11 ? d : d === "indoor" ? 3 : 5);

export interface ShootoutShot { teamId: string; shooterId: string; scored: boolean }
export interface ShootoutState {
  complete: boolean;
  winnerTeamId: string | null;
  scores: { home: number; away: number };
  /** Which stage the next shot belongs to. */
  stage: "set1" | "sudden_pairs";
  /** The team expected to shoot next; null once decided. */
  nextTeamId: string | null;
  issues: string[];
}

/** The team that shoots at position `i` (0-based) when `first` started set 1 and `second` is the other side. */
export function expectedTeam(i: number, n: number, first: string, second: string): string {
  if (i < 2 * n) return i % 2 === 0 ? first : second;
  const pair = Math.floor((i - 2 * n) / 2);
  const starter = pair % 2 === 0 ? first : second;
  const other = starter === first ? second : first;
  return (i - 2 * n) % 2 === 0 ? starter : other;
}

/**
 * Reads a shootout in the order it was shot. `first` is the team that shot first (home unless the record shows
 * otherwise: pass the team of the first attempt). Reports anything that breaks the rules rather than throwing.
 */
export function evaluateShootout(shots: ShootoutShot[], homeTeamId: string, awayTeamId: string, discipline: Discipline | string | number | null | undefined): ShootoutState {
  const n = shootersPerSide(discipline);
  const first = shots[0]?.teamId === awayTeamId ? awayTeamId : homeTeamId;
  const second = first === homeTeamId ? awayTeamId : homeTeamId;
  const issues: string[] = [];
  const goals: Record<string, number> = { [homeTeamId]: 0, [awayTeamId]: 0 };
  const taken: Record<string, number> = { [homeTeamId]: 0, [awayTeamId]: 0 };
  const used: Record<string, Set<string>> = { [homeTeamId]: new Set(), [awayTeamId]: new Set() };
  const inSet: Record<string, Set<string>> = { [homeTeamId]: new Set(), [awayTeamId]: new Set() };
  let winner: string | null = null;
  let pairGoals: Record<string, number> = { [homeTeamId]: 0, [awayTeamId]: 0 };

  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    if (s.teamId !== homeTeamId && s.teamId !== awayTeamId) { issues.push(`Attempt ${i + 1} is by a team that isn't playing`); continue; }
    if (winner) { issues.push(`The shootout was already decided before attempt ${i + 1}`); break; }
    const want = expectedTeam(i, n, first, second);
    if (s.teamId !== want) issues.push(`Attempt ${i + 1} should be taken by the other team`);
    const suddenDeath = i >= 2 * n;
    if (s.shooterId) {
      if (!suddenDeath && inSet[s.teamId].has(s.shooterId)) issues.push(`A player has shot twice in the same round (attempt ${i + 1})`);
      if (suddenDeath && used[s.teamId].has(s.shooterId)) issues.push(`Sudden death needs players who haven't shot yet (attempt ${i + 1})`);
      inSet[s.teamId].add(s.shooterId);
    }
    used[s.teamId].add(s.shooterId);
    taken[s.teamId]++;
    if (s.scored) { goals[s.teamId]++; pairGoals[s.teamId]++; }

    if (i === 2 * n - 1) pairGoals = { [homeTeamId]: 0, [awayTeamId]: 0 }; // sudden-death pairs start from nothing
    if (i < 2 * n) {
      const rem = (t: string) => n - taken[t];
      if (goals[first] > goals[second] + rem(second)) winner = first;
      else if (goals[second] > goals[first] + rem(first)) winner = second;
    } else if ((i - 2 * n) % 2 === 1) { // a sudden-death pair (one shot each) has just finished
      if (pairGoals[first] !== pairGoals[second]) winner = pairGoals[first] > pairGoals[second] ? first : second;
      pairGoals = { [homeTeamId]: 0, [awayTeamId]: 0 };
    }
  }
  const count = shots.length;
  return {
    complete: winner !== null, winnerTeamId: winner, scores: { home: goals[homeTeamId], away: goals[awayTeamId] },
    stage: count < 2 * n ? "set1" : "sudden_pairs",
    nextTeamId: winner ? null : expectedTeam(count, n, first, second), issues,
  };
}
