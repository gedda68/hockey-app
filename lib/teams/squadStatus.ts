// lib/teams/squadStatus.ts — can this team field a side? From the squad, who has marked themselves away, and who is named.
// Pure (no database).

/** A hockey side is 11 on the pitch plus at least one substitute. */
export const MIN_SQUAD = 12;

export type Level = "ok" | "tight" | "short";
export interface Outlook { squad: number; away: number; available: number; named: number; level: Level; text: string }

export function assess(i: { squad: number; away: number; named: number; minSquad?: number }): Outlook {
  const min = i.minSquad ?? MIN_SQUAD;
  const available = Math.max(0, i.squad - i.away);
  const level: Level = available < min ? "short" : available === min ? "tight" : "ok";
  const text =
    i.squad === 0 ? "No players in this squad yet."
    : level === "short" ? `Only ${available} available. You need ${min}.${i.away ? ` ${i.away} marked away.` : ""}`
    : level === "tight" ? `Exactly ${available} available. One more away and you're short.`
    : `${available} of ${i.squad} available.`;
  return { squad: i.squad, away: i.away, available, named: i.named, level, text };
}

/** Whole days from today to a match (both as YYYY-MM-DD), for "tomorrow" / "in 3 days" wording. */
export function daysUntil(day: string, today: string): number {
  return Math.round((Date.parse(day + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86400000);
}
export function whenText(n: number): string { return n <= 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`; }

/** Squad named but not enough to field a side, or nobody named close to the game. */
export function lineupNote(o: Outlook, daysAway: number): string | null {
  if (o.named === 0) return daysAway <= 2 ? "Squad not named yet" : null;
  if (o.named < MIN_SQUAD) return `Only ${o.named} named`;
  return null;
}
