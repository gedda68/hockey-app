// lib/competitions/shootoutRules.ts
// Finals shootout: who shoots when, when it is decided, and who may shoot.
//
//  Field hockey: 5 shooters a side. Indoor hockey: 3 a side. Everything else is the same.
//  Set 1: the shooters of each side alternate; most goals wins. Early finish once one side can no longer be caught.
//  Set 2 (if level): sudden death, the same number of shooters a side, the team that shot second in set 1 shoots first,
//         and it ends at the first pair where one side scores and the other doesn't. All level after that set:
//  Set 3 on: sudden death one pair at a time, with players who haven't shot yet, until a pair separates the teams.
//         The team that started set 1 starts the first pair, then the starter alternates each pair.
// Pure: no database.

export type Discipline = "field" | "indoor";
export const shootersPerSide = (d: Discipline | string | null | undefined): number => (d === "indoor" ? 3 : 5);

export interface ShootoutShot { teamId: string; shooterId: string; scored: boolean }
export interface ShootoutState {
  complete: boolean;
  winnerTeamId: string | null;
  scores: { home: number; away: number };
  /** Which stage the next shot belongs to. */
  stage: "set1" | "sudden_set2" | "sudden_pairs";
  /** The team expected to shoot next; null once decided. */
  nextTeamId: string | null;
  issues: string[];
}

/** The team that shoots at position `i` (0-based) when `first` started set 1 and `second` is the other side. */
export function expectedTeam(i: number, n: number, first: string, second: string): string {
  if (i < 2 * n) return i % 2 === 0 ? first : second;
  if (i < 4 * n) return (i - 2 * n) % 2 === 0 ? second : first;
  const pair = Math.floor((i - 4 * n) / 2);
  const starter = pair % 2 === 0 ? first : second;
  const other = starter === first ? second : first;
  return (i - 4 * n) % 2 === 0 ? starter : other;
}

/**
 * Reads a shootout in the order it was shot. `first` is the team that shot first (home unless the record shows
 * otherwise: pass the team of the first attempt). Reports anything that breaks the rules rather than throwing.
 */
export function evaluateShootout(shots: ShootoutShot[], homeTeamId: string, awayTeamId: string, discipline: Discipline | string | null | undefined): ShootoutState {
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
    const setNo = i < 2 * n ? 1 : i < 4 * n ? 2 : 3;
    if (i === 2 * n || i === 4 * n) { inSet[homeTeamId].clear(); inSet[awayTeamId].clear(); }
    if (s.shooterId) {
      if (setNo < 3 && inSet[s.teamId].has(s.shooterId)) issues.push(`A player has shot twice in the same set (attempt ${i + 1})`);
      if (setNo === 3 && used[s.teamId].has(s.shooterId)) issues.push(`Sudden death needs players who haven't shot yet (attempt ${i + 1})`);
      inSet[s.teamId].add(s.shooterId);
    }
    used[s.teamId].add(s.shooterId);
    taken[s.teamId]++;
    if (s.scored) { goals[s.teamId]++; pairGoals[s.teamId]++; }

    if (i < 2 * n) {
      const rem = (t: string) => n - taken[t];
      if (goals[first] > goals[second] + rem(second)) winner = first;
      else if (goals[second] > goals[first] + rem(first)) winner = second;
    } else if ((i - 2 * n) % 2 === 1) { // a sudden-death pair has just finished
      if (pairGoals[first] !== pairGoals[second]) winner = pairGoals[first] > pairGoals[second] ? first : second;
      pairGoals = { [homeTeamId]: 0, [awayTeamId]: 0 };
    }
  }
  const count = shots.length;
  return {
    complete: winner !== null, winnerTeamId: winner, scores: { home: goals[homeTeamId], away: goals[awayTeamId] },
    stage: count < 2 * n ? "set1" : count < 4 * n ? "sudden_set2" : "sudden_pairs",
    nextTeamId: winner ? null : expectedTeam(count, n, first, second), issues,
  };
}
