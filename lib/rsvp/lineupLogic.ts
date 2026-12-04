// lib/rsvp/lineupLogic.ts
// The pure part of the match-day lineup answers. Kept apart from lineup.ts (which reads the database) so the lineup
// screen, a client component, can use it without pulling the database driver into the browser bundle.

import type { RsvpAnswer } from "@/lib/rsvp/logic";

export interface LineupRsvp { requestId: string; answers: Record<string, { answer: RsvpAnswer | null; note?: string }> }

export interface LineupCounts { in: number; maybe: number; out: number; none: number }
export function countAnswers(answers: LineupRsvp["answers"]): LineupCounts {
  const c: LineupCounts = { in: 0, maybe: 0, out: 0, none: 0 };
  for (const a of Object.values(answers)) c[a.answer ?? "none"]++;
  return c;
}

/** Players who said they're in and aren't in the lineup yet. */
export const inNotYetSelected = (answers: LineupRsvp["answers"], selected: Iterable<string>): string[] => {
  const have = new Set(selected);
  return Object.entries(answers).filter(([id, a]) => a.answer === "in" && !have.has(id)).map(([id]) => id);
};

/** Picked for the lineup but said they can't make it. */
export const pickedButOut = (answers: LineupRsvp["answers"], selected: Iterable<string>): string[] =>
  [...selected].filter((id) => answers[id]?.answer === "out");
