// lib/competitions/matchLineup.ts
// Who actually played in a match, taken from its line-up (`fixture_lineups`). Pure, so it is easy to test.

export type LineupPlayerRow = {
  memberId: string;
  shirtNumber?: number | null;
  isGoalkeeper?: boolean;
  started?: boolean;
  didNotPlay?: boolean;
};

export type PlayedOption = { memberId: string; displayName: string; jerseyNumber: number | null; isGoalkeeper: boolean; started: boolean };

/** Named in the match squad and not marked as someone who never took the field. */
export const playedMemberIds = (players: LineupPlayerRow[]): Set<string> =>
  new Set(players.filter((p) => p?.memberId && p.didNotPlay !== true).map((p) => String(p.memberId)));

/**
 * The people to offer for events: those who played, with the shirt number worn in this match
 * (falling back to the team roster's number), goalkeepers marked. Returns null when no line-up has been recorded,
 * so the caller can fall back to the whole roster.
 */
export function playedOptions(
  players: LineupPlayerRow[] | null | undefined,
  names: Map<string, { displayName: string; jerseyNumber?: number | null }>,
): PlayedOption[] | null {
  if (!players || players.length === 0) return null;
  const out: PlayedOption[] = [];
  for (const p of players) {
    if (!p?.memberId || p.didNotPlay === true) continue;
    const n = names.get(String(p.memberId));
    out.push({
      memberId: String(p.memberId),
      displayName: n?.displayName || String(p.memberId),
      jerseyNumber: typeof p.shirtNumber === "number" ? p.shirtNumber : n?.jerseyNumber ?? null,
      isGoalkeeper: p.isGoalkeeper === true,
      started: p.started === true,
    });
  }
  return out;
}

/** Kinds where the named player must have played (everything that names a player). */
export function playersToCheck(e: { kind: string; memberId?: string | null; assistMemberId?: string | null }): string[] {
  return [e.memberId, e.assistMemberId].filter((x): x is string => !!x);
}

/** Every named line-up needs a goalkeeper, and when a starting side is marked one of the starters must be a goalkeeper. */
export function startingKeeperProblem(players: LineupPlayerRow[]): string | null {
  const named = players.filter((p) => p?.memberId && p.didNotPlay !== true);
  if (named.length === 0) return null;
  const starters = named.filter((p) => p.started === true);
  if (starters.length > 0 && !starters.some((p) => p.isGoalkeeper === true)) return "Choose a goalkeeper in the starting line-up.";
  return null;
}

/** The goalkeepers named in a line-up (up to two), starter first. */
export function lineupKeepers(players: LineupPlayerRow[] | null | undefined): string[] {
  const gks = (players ?? []).filter((p) => p?.memberId && p.isGoalkeeper === true && p.didNotPlay !== true);
  return [...gks.filter((p) => p.started === true), ...gks.filter((p) => p.started !== true)].map((p) => String(p.memberId));
}

/** Who is in goal now: the one chosen on the scorer screen if still a named keeper, otherwise the starting keeper. */
export function keeperOnField(players: LineupPlayerRow[] | null | undefined, chosen?: string | null): string | null {
  const keepers = lineupKeepers(players);
  if (chosen && keepers.includes(chosen)) return chosen;
  return keepers[0] ?? null;
}
