// lib/competitions/bonusGoal.ts
// The optional "bonus goal" rule, for any match (league, tournament or other):
//  After a field goal, or a penalty stroke goal that was awarded from open play, there is ONE shootout attempt:
//  the scorer against the opposing goalkeeper. If the scorer scores, the team is awarded an extra goal.
//  Nothing is awarded after a goal from a penalty corner, or a stroke that came from a penalty corner.
// Pure: no database. Safe for browser and server.

export type GoalOrigin = "field" | "penalty_corner";
interface E { eventId?: string; kind: string; teamId: string; memberId?: string; origin?: string | null; forEventId?: string | null }

export const BONUS_KINDS = ["bonus_goal", "bonus_miss"] as const;
export const isBonusKind = (k: string) => (BONUS_KINDS as readonly string[]).includes(k);

/** Does this event earn a bonus attempt? Needs the origin to be recorded as open play, so older events never do. */
export function earnsBonusAttempt(e: E): boolean {
  return (e.kind === "goal" || e.kind === "penalty_stroke_goal") && e.origin === "field" && !!e.memberId;
}

/** Goals still waiting for their one attempt. */
export function pendingBonusAttempts(events: E[]): E[] {
  const done = new Set(events.filter((e) => isBonusKind(e.kind) && e.forEventId).map((e) => e.forEventId));
  return events.filter((e) => earnsBonusAttempt(e) && e.eventId && !done.has(e.eventId));
}

/** Checks a new bonus attempt against the events already recorded. Returns an error message, or null when it is fine. */
export function bonusAttemptError(rule: boolean, ev: E, existing: E[]): string | null {
  if (!isBonusKind(ev.kind)) return null;
  if (!rule) return "The bonus goal rule is not switched on for this match.";
  const trigger = existing.find((e) => e.eventId && e.eventId === ev.forEventId);
  if (!trigger) return "A bonus attempt must follow a goal that is already recorded.";
  if (!earnsBonusAttempt(trigger)) return "A bonus attempt only follows a field goal, or a stroke awarded from open play, never a penalty corner.";
  if (trigger.teamId !== ev.teamId || trigger.memberId !== ev.memberId) return "The bonus attempt is taken by the player who scored.";
  if (existing.some((e) => isBonusKind(e.kind) && e.forEventId === ev.forEventId && e.eventId !== ev.eventId)) return "That goal has already had its bonus attempt.";
  return null;
}

/** Checks a whole list of events (the whole-list editor): every bonus attempt must follow an eligible goal, once. */
export function bonusListError(rule: boolean, events: E[]): string | null {
  for (const ev of events) {
    const err = bonusAttemptError(rule, ev, events.filter((x) => x !== ev));
    if (err) return err;
  }
  return null;
}

/** Stats for the score sheet. */
export function bonusSummary(events: E[]): { goals: number; misses: number } {
  return { goals: events.filter((e) => e.kind === "bonus_goal").length, misses: events.filter((e) => e.kind === "bonus_miss").length };
}
