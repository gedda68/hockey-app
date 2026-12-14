// lib/scoring/scorerRules.ts
// Pure helpers for the phone scorer screen: the score from events, the match clock, and the queue of changes
// that wait on the phone until they can be sent. No database or browser code here, so it is easy to test.

import type { FixtureMatchEventKind, PenaltyCornerOutcome } from "@/types";

export type ScorerEvent = {
  eventId: string;
  kind: FixtureMatchEventKind;
  teamId: string;
  memberId: string;
  assistMemberId?: string | null;
  outcome?: PenaltyCornerOutcome | null;
  /** Goals and penalty strokes: "field" (open play) or "penalty_corner". */
  origin?: "field" | "penalty_corner" | null;
  /** Bonus attempts: the goal this follows, and the keeper faced. */
  forEventId?: string | null;
  goalkeeperMemberId?: string | null;
  /** Green and yellow cards: minutes off the field. */
  durationMinutes?: number | null;
  /** Cards: why it was given. */
  reason?: string | null;
  period?: number | null;
  minute?: number | null;
  notes?: string | null;
};

/** Goals that count towards the score, including a bonus goal (shootout goals are kept apart). */
const SCORING_KINDS: FixtureMatchEventKind[] = ["goal", "penalty_stroke_goal", "bonus_goal"];

export function scoreFromEvents(events: Pick<ScorerEvent, "kind" | "teamId">[], homeTeamId: string, awayTeamId: string): { home: number; away: number } {
  let home = 0;
  let away = 0;
  for (const e of events) {
    if (!SCORING_KINDS.includes(e.kind)) continue;
    if (e.teamId === homeTeamId) home++;
    else if (e.teamId === awayTeamId) away++;
  }
  return { home, away };
}

/** The shootout, shown separately from the match score. */
export function shootoutFromEvents(events: Pick<ScorerEvent, "kind" | "teamId">[], homeTeamId: string, awayTeamId: string): { home: number; away: number } {
  let home = 0;
  let away = 0;
  for (const e of events) {
    if (e.kind !== "shootout_goal") continue;
    if (e.teamId === homeTeamId) home++;
    else if (e.teamId === awayTeamId) away++;
  }
  return { home, away };
}

// ── Match clock ──────────────────────────────────────────────────────────────

export type ScorerClock = {
  /** Current period, starting at 1. */
  period: number;
  /** Time played before the current run began, in milliseconds. */
  accumulatedMs: number;
  /** When the current run began (epoch ms), or null when the clock is stopped. */
  runningSince: number | null;
};

export const newClock = (): ScorerClock => ({ period: 1, accumulatedMs: 0, runningSince: null });

export const clockElapsedMs = (c: ScorerClock, now: number): number => c.accumulatedMs + (c.runningSince != null ? Math.max(0, now - c.runningSince) : 0);

/** Minute of play, counted from 1 (the first minute is 1). */
export const clockMinute = (c: ScorerClock, now: number): number => Math.min(150, Math.floor(clockElapsedMs(c, now) / 60000) + 1);

export function clockLabel(c: ScorerClock, now: number): string {
  const s = Math.floor(clockElapsedMs(c, now) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export const clockStart = (c: ScorerClock, now: number): ScorerClock => (c.runningSince != null ? c : { ...c, runningSince: now });
export const clockStop = (c: ScorerClock, now: number): ScorerClock => (c.runningSince == null ? c : { ...c, accumulatedMs: clockElapsedMs(c, now), runningSince: null });
/** End of a period: the clock stops and the next period begins (the clock keeps counting from where it stopped). */
export const clockNextPeriod = (c: ScorerClock, now: number): ScorerClock => ({ ...clockStop(c, now), period: Math.min(99, c.period + 1) });
/** Correct the clock by hand, in whole minutes (for a late start or a mistake). */
export const clockSetMinute = (c: ScorerClock, minuteOfPlay: number, now: number): ScorerClock => ({
  ...c,
  accumulatedMs: Math.max(0, (Math.round(minuteOfPlay) - 1) * 60000),
  runningSince: c.runningSince != null ? now : null,
});

// ── Queue of changes waiting to be sent ─────────────────────────────────────

export type ScorerOp = { op: "add"; event: ScorerEvent } | { op: "undo"; eventId: string };

/** What the screen shows right now: the saved events plus the queued changes, in order. */
export function applyOps(saved: ScorerEvent[], queue: ScorerOp[]): ScorerEvent[] {
  let out = [...saved];
  for (const q of queue) {
    if (q.op === "add") {
      if (!out.some((e) => e.eventId === q.event.eventId)) out.push(q.event);
    } else {
      out = out.filter((e) => e.eventId !== q.eventId);
    }
  }
  return out;
}

/** An undo of something that is still only in the queue just cancels it, so nothing needs sending. */
export function enqueueUndo(queue: ScorerOp[], eventId: string): ScorerOp[] {
  const pending = queue.some((q) => q.op === "add" && q.event.eventId === eventId);
  if (pending) return queue.filter((q) => !(q.op === "add" && q.event.eventId === eventId));
  return [...queue, { op: "undo", eventId }];
}

export const newEventId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `ev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

/** Shorthand for what each button records. */
export type QuickKind = "goal" | "penalty_stroke_goal" | "green_card" | "yellow_card" | "red_card" | "gk_save" | "penalty_corner" | "long_corner" | "circle_entry";

export const QUICK_LABEL: Record<QuickKind, string> = {
  goal: "Goal",
  penalty_stroke_goal: "Penalty stroke goal",
  green_card: "Green card",
  yellow_card: "Yellow card",
  red_card: "Red card",
  gk_save: "Save",
  penalty_corner: "Penalty corner",
  long_corner: "Long corner",
  circle_entry: "Circle entry",
};
