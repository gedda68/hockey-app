// lib/teams/squadStatus.ts — can this team field a side? From the squad, who can't play, who is named, and the goalkeepers.
// Pure (no database). Rules: 11 players make a side and one of them must be a goalkeeper; fewer than 7 able to take the
// field is a forfeit (FIH); a match-day squad is at most 18 with at most 2 goalkeepers.

export const SIDE = 11;
export const MIN_TO_TAKE_FIELD = 7;
export const MAX_SQUAD = 18;
export const MAX_KEEPERS = 2;

export type Level = "ok" | "tight" | "short" | "forfeit";
export interface Answers { confirmed: number; maybe: number; waiting: number }
export interface Outlook {
  squad: number; away: number; available: number; keepers: number; named: number; level: Level; text: string; answers: Answers | null;
}

/** A goalkeeper on a team roster row. */
export const isKeeperRow = (r: { roleId?: unknown; position?: unknown }): boolean =>
  r?.roleId === "role-goalkeeper" || (typeof r?.position === "string" && /goal\s*keep|goalie|\bGK\b/i.test(r.position));

export function assess(i: { squad: number; away: number; named: number; keepersAvailable?: number | null; answers?: Answers | null }): Outlook {
  const available = Math.max(0, i.squad - i.away);
  const keepers = i.keepersAvailable ?? -1; // -1: not known
  const noKeeper = keepers === 0 && available > 0;
  let level: Level = available < MIN_TO_TAKE_FIELD ? "forfeit" : available < SIDE ? "short" : available === SIDE ? "tight" : "ok";
  if (noKeeper && (level === "ok" || level === "tight")) level = "short";
  const parts: string[] = [];
  if (i.squad === 0) parts.push("No players in this squad yet.");
  else if (level === "forfeit") parts.push(`Only ${available} available. Fewer than ${MIN_TO_TAKE_FIELD} able to take the field is a forfeit.`);
  else if (available < SIDE) parts.push(`Only ${available} available. A full side is ${SIDE}, including a goalkeeper.`);
  else if (available === SIDE) parts.push(`Exactly ${SIDE} available, with no substitutes.`);
  else parts.push(`${available} of ${i.squad} available.`);
  if (i.squad > 0 && noKeeper) parts.push("No goalkeeper available.");
  const a = i.answers ?? null;
  if (a && i.squad > 0) parts.push(`${a.confirmed} confirmed${a.maybe ? `, ${a.maybe} maybe` : ""}${a.waiting ? `, ${a.waiting} yet to answer` : ""}.`);
  return { squad: i.squad, away: i.away, available, keepers: Math.max(0, keepers), named: i.named, level, text: parts.join(" "), answers: a };
}

export type Status = "away" | "out" | "in" | "maybe" | "waiting";
/** Each player once: away beats "can't make it", which beats the rest. */
export function playerStatus(awayIds: Set<string>, answer: "in" | "out" | "maybe" | null | undefined, id: string): Status {
  if (awayIds.has(id)) return "away";
  return answer === "out" ? "out" : answer === "in" ? "in" : answer === "maybe" ? "maybe" : "waiting";
}

/** Whole days from today to a match (both as YYYY-MM-DD), for "tomorrow" / "in 3 days" wording. */
export function daysUntil(day: string, today: string): number {
  return Math.round((Date.parse(day + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86400000);
}
export function whenText(n: number): string { return n <= 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`; }

/** Squad named but not enough to field a side, or nobody named close to the game. */
export function lineupNote(o: Outlook, daysAway: number): string | null {
  if (o.named === 0) return daysAway <= 2 ? "Squad not named yet" : null;
  if (o.named < SIDE) return `Only ${o.named} named. A side is ${SIDE}.`;
  return null;
}

/** Format overrides a competition may set (juniors playing a smaller game): players in a side, and the fewest able to take the field. */
export interface SquadRules { side: number; minToPlay: number }
export function squadRulesOf(sc: { squadRules?: { side?: unknown; minToPlay?: unknown } | null } | null | undefined): SquadRules {
  const side = Number(sc?.squadRules?.side), play = Number(sc?.squadRules?.minToPlay);
  const s = Number.isInteger(side) && side >= 5 && side <= SIDE ? side : SIDE;
  const m = Number.isInteger(play) && play >= 3 && play <= s ? play : Math.min(MIN_TO_TAKE_FIELD, s);
  return { side: s, minToPlay: m };
}

/**
 * Problems with a match-day squad as named, or null. Before kick-off a side needs a full complement with a goalkeeper;
 * from kick-off the fewest that can take the field is enough (so late drop-outs can still be recorded).
 * A squad already saved over the maximum can be saved again as long as it doesn't grow.
 */
export function squadProblem(players: { isGoalkeeper?: boolean }[], o: { started?: boolean; previousCount?: number; rules?: SquadRules } = {}): string | null {
  const rules = o.rules ?? { side: SIDE, minToPlay: MIN_TO_TAKE_FIELD };
  const n = players.length, keepers = players.filter((p) => p.isGoalkeeper).length;
  if (n > MAX_SQUAD && !(typeof o.previousCount === "number" && o.previousCount > MAX_SQUAD && n <= o.previousCount)) return `A match squad can have at most ${MAX_SQUAD} players (you've named ${n}).`;
  if (keepers > MAX_KEEPERS) return `A match squad can have at most ${MAX_KEEPERS} goalkeepers (you've named ${keepers}).`;
  const need = o.started ? rules.minToPlay : rules.side;
  if (n < need) return o.started
    ? `At least ${need} players are needed to take the field. Fewer than that is a forfeit.`
    : `Name at least ${need} players, including a goalkeeper, before the match starts (you've named ${n}).`;
  if (keepers < 1) return "Name a goalkeeper. Every squad needs at least one.";
  return null;
}
