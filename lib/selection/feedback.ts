// lib/selection/feedback.ts
// Per-window switches set by the chair of the selection panel, and written feedback for players who weren't
// selected. Appeals default to ON (so nothing changes for existing windows); feedback defaults to OFF.
// Pure: no database.

export interface PanelSettings { appealsEnabled: boolean; feedbackEnabled: boolean }
export const settingsOf = (panel: { appealsEnabled?: unknown; feedbackEnabled?: unknown } | null | undefined): PanelSettings => ({
  appealsEnabled: panel?.appealsEnabled !== false,
  feedbackEnabled: panel?.feedbackEnabled === true,
});

export const MIN_FEEDBACK = 20;
export const MAX_FEEDBACK = 2000;

export interface Feedback { windowId: string; nominationId: string; memberId: string; text: string; by: string; byName?: string; updatedAt: string }

export function validateFeedback(text: unknown): string | null {
  const t = typeof text === "string" ? text.trim() : "";
  if (t.length < MIN_FEEDBACK) return `Write at least ${MIN_FEEDBACK} characters of feedback`;
  if (t.length > MAX_FEEDBACK) return `Feedback can be at most ${MAX_FEEDBACK} characters`;
  return null;
}

/** Why feedback can't be written for this nominee; null when it can. */
export function feedbackWriteProblem(s: PanelSettings, win: { status: string }, nom: { status: string; squadOrder?: number | null }): string | null {
  if (!s.feedbackEnabled) return "The chair hasn't switched player feedback on for this squad";
  if (!["finalised", "ratified", "published"].includes(win.status)) return "Feedback can be written once the squad has been finalised";
  if (nom.squadOrder != null) return "This player was selected";
  if (!["accepted", "rejected", "declined"].includes(nom.status)) return "Only a considered nomination can have feedback";
  return null;
}

/** Players see feedback only once the squad is published and the chair has feedback switched on. */
export const visibleToPlayer = (s: PanelSettings, win: { status: string }) => s.feedbackEnabled && win.status === "published";
