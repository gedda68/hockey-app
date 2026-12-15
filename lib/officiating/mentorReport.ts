// lib/officiating/mentorReport.ts
// Umpire mentor reports: a mentor watches a match and rates each umpire out of 10, with positive and recommended
// feedback on set areas. Pure (no database) so it is easy to test.

import { z } from "zod";

export const MENTOR_REPORTS_COLLECTION = "umpire_mentor_reports";

export const MENTOR_AREAS = [
  { key: "positioning", label: "Positioning and movement" },
  { key: "rules", label: "Rule understanding, interpretation and implementation" },
  { key: "demeanor", label: "Body language and demeanor" },
  { key: "interaction", label: "Interaction with players and officials" },
  { key: "teamwork", label: "Working with the other umpire" },
  { key: "other", label: "Other feedback" },
] as const;
export type MentorAreaKey = (typeof MENTOR_AREAS)[number]["key"];

const Text = z.string().trim().max(1000).nullable().optional();
export const AreaFeedbackSchema = z.object({ positive: Text, recommended: Text }).strict();
export type AreaFeedback = z.infer<typeof AreaFeedbackSchema>;

const areaShape = Object.fromEntries(MENTOR_AREAS.map((a) => [a.key, AreaFeedbackSchema.optional()])) as Record<MentorAreaKey, z.ZodOptional<typeof AreaFeedbackSchema>>;

export const MentorReportBodySchema = z.object({
  fixtureId: z.string().trim().min(1),
  seasonCompetitionId: z.string().trim().min(1),
  /** The umpire being assessed (as stored on the fixture). */
  umpireId: z.string().trim().min(1),
  /** Objective rating, 1 to 10. */
  rating: z.number().int().min(1).max(10).nullable().optional(),
  areas: z.object(areaShape).strict().default({}),
  submit: z.boolean().default(false),
}).strict();
export type MentorReportBody = z.infer<typeof MentorReportBodySchema>;

const has = (s: string | null | undefined) => !!s && s.trim().length > 0;

/** To hand a report in: a rating, and something said (positive or recommended) for every area except "other". */
export function mentorReportProblem(b: Pick<MentorReportBody, "rating" | "areas">): string | null {
  if (b.rating == null) return "Give a rating out of 10.";
  for (const a of MENTOR_AREAS) {
    if (a.key === "other") continue;
    const f = b.areas?.[a.key];
    if (!has(f?.positive) && !has(f?.recommended)) return `Add some feedback for "${a.label}" (what went well or what to work on).`;
  }
  return null;
}

/** Average of the handed-in ratings, one decimal; null when there are none. */
export function averageRating(ratings: (number | null | undefined)[]): number | null {
  const r = ratings.filter((x): x is number => typeof x === "number");
  return r.length ? Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 10) / 10 : null;
}

/** A mentor cannot assess themselves. */
export const isOwnReport = (mentorKeys: Set<string>, umpireId: string) => mentorKeys.has(umpireId);
