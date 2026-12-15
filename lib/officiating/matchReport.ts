// lib/officiating/matchReport.ts
// Umpire match reports: what an umpire records after a match (start, pitch, incidents, notes), and when one is due.
// Pure (no database) so it is easy to test. Incident notes are private to the author and the association's officiating managers.

import { z } from "zod";

export const MATCH_REPORTS_COLLECTION = "match_reports";

export const PITCH_CONDITIONS = ["good", "fair", "poor", "unplayable"] as const;
export const INCIDENT_KINDS = ["misconduct", "injury", "safety", "spectator", "equipment", "other"] as const;
export const INCIDENT_LABEL: Record<(typeof INCIDENT_KINDS)[number], string> = {
  misconduct: "Player or team conduct", injury: "Injury", safety: "Safety concern", spectator: "Spectator or sideline", equipment: "Equipment or pitch", other: "Something else",
};

export const IncidentSchema = z.object({
  kind: z.enum(INCIDENT_KINDS),
  /** Which side it concerned, when it concerned one. */
  teamId: z.string().trim().max(120).nullable().optional(),
  minute: z.number().int().min(0).max(200).nullable().optional(),
  description: z.string().trim().min(3).max(1000),
}).strict();

export const MatchReportBodySchema = z.object({
  fixtureId: z.string().trim().min(1),
  seasonCompetitionId: z.string().trim().min(1),
  startedOnTime: z.boolean().nullable().optional(),
  lateStartMinutes: z.number().int().min(0).max(240).nullable().optional(),
  pitch: z.enum(PITCH_CONDITIONS).nullable().optional(),
  /** The score on the system is the score the umpire saw. */
  scoreAgrees: z.boolean().nullable().optional(),
  scoreNote: z.string().trim().max(500).nullable().optional(),
  incidents: z.array(IncidentSchema).max(20).default([]),
  notes: z.string().trim().max(2000).nullable().optional(),
  /** false saves a draft; true hands the report in. */
  submit: z.boolean().default(false),
}).strict();
export type MatchReportBody = z.infer<typeof MatchReportBodySchema>;

/** What must be filled in before a report can be handed in. Returns null when it is complete. */
export function reportProblem(b: Pick<MatchReportBody, "startedOnTime" | "lateStartMinutes" | "pitch" | "scoreAgrees" | "scoreNote">): string | null {
  if (b.startedOnTime == null) return "Say whether the match started on time.";
  if (b.startedOnTime === false && (b.lateStartMinutes == null || b.lateStartMinutes < 1)) return "Say how many minutes late it started.";
  if (!b.pitch) return "Say what the pitch was like.";
  if (b.scoreAgrees == null) return "Say whether the score on the system matches what you saw.";
  if (b.scoreAgrees === false && !(b.scoreNote ?? "").trim()) return "Say what the score was.";
  return null;
}

/** A report is expected once the match has had time to be played (start plus 90 minutes). */
export const REPORT_DUE_AFTER_MINUTES = 90;
export function reportDueFrom(scheduledStart: string | null | undefined): number | null {
  if (!scheduledStart) return null;
  const t = new Date(scheduledStart).getTime();
  return Number.isFinite(t) ? t + REPORT_DUE_AFTER_MINUTES * 60_000 : null;
}

export type ReportState = "not_yet" | "due" | "draft" | "submitted";
export function reportState(o: { scheduledStart?: string | null; report?: object | null; now?: number }): ReportState {
  const status = (o.report as { status?: string } | null | undefined)?.status;
  if (status === "submitted") return "submitted";
  if (status === "draft") return "draft";
  const due = reportDueFrom(o.scheduledStart);
  return due != null && (o.now ?? Date.now()) >= due ? "due" : "not_yet";
}

export const STATE_LABEL: Record<ReportState, string> = { not_yet: "Not due yet", due: "Report due", draft: "Draft saved", submitted: "Handed in" };

/** Counts for the association view. */
export function summarise(states: ReportState[]): { due: number; draft: number; submitted: number; notYet: number } {
  return { due: states.filter((s) => s === "due").length, draft: states.filter((s) => s === "draft").length, submitted: states.filter((s) => s === "submitted").length, notYet: states.filter((s) => s === "not_yet").length };
}
