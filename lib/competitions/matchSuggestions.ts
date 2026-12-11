// AI (or any automatic) suggestions for match events. Nothing here changes a match by itself: a suggestion
// waits as "proposed" until a person confirms or rejects it on the scorer screen. Only confirmed suggestions
// become real match events, so the public page, statistics and notifications never see an unchecked guess.
// Pure helpers, no database.

import { z } from "zod";
import { FixtureMatchEventKindSchema, PenaltyCornerOutcomeSchema } from "@/lib/db/schemas/leagueFixture.schema";

export const SUGGESTIONS_COLLECTION = "match_event_suggestions";
/** Suggestions less sure than this are stored (for accuracy tracking) but not shown to the scorer. */
export const SHOW_FROM_CONFIDENCE = 0.5;

export const IngestSchema = z
  .object({
    fixtureId: z.string().trim().min(1).max(80),
    /** Who or what made the suggestions, e.g. "ai:vision-v1". Accuracy is tracked per source. */
    source: z.string().trim().min(1).max(60),
    suggestions: z
      .array(
        z.object({
          /** The sender's own id for this suggestion, so sending it twice adds it once. */
          externalId: z.string().trim().min(1).max(80),
          kind: FixtureMatchEventKindSchema,
          teamId: z.string().trim().min(1).max(80),
          memberId: z.string().trim().max(80).optional(),
          assistMemberId: z.string().trim().max(80).nullable().optional(),
          outcome: PenaltyCornerOutcomeSchema.nullable().optional(),
          minute: z.number().int().min(0).max(150).nullable().optional(),
          period: z.number().int().min(1).max(9).nullable().optional(),
          confidence: z.number().min(0).max(1),
          /** Where in the video it happened, so the scorer can jump to the clip. */
          videoTimeSec: z.number().min(0).max(86400).nullable().optional(),
          clipUrl: z.string().trim().url().max(500).refine((u) => u.startsWith("https://"), "https only").nullable().optional(),
        }),
      )
      .min(1)
      .max(50),
  })
  .strict();

export type SuggestionStatus = "proposed" | "confirmed" | "rejected";

export type SuggestionRow = {
  suggestionId: string;
  fixtureId: string;
  seasonCompetitionId: string;
  owningAssociationId: string;
  source: string;
  externalId: string;
  status: SuggestionStatus;
  kind: string;
  teamId: string;
  memberId: string;
  assistMemberId: string | null;
  outcome: string | null;
  minute: number | null;
  period: number | null;
  confidence: number;
  videoTimeSec: number | null;
  clipUrl: string | null;
  createdAt: string;
  decidedAt?: string | null;
  decidedBy?: string | null;
  /** The match event this became, once confirmed. */
  confirmedEventId?: string | null;
  /** True when the person changed what the AI proposed before confirming. */
  corrected?: boolean;
};

export type SuggestionEdits = Partial<Pick<SuggestionRow, "kind" | "teamId" | "memberId" | "assistMemberId" | "outcome" | "minute" | "period">>;

/** The match event a suggestion becomes when confirmed (with any changes the person made). */
export function eventFromSuggestion(s: SuggestionRow, edits: SuggestionEdits = {}) {
  const v = { ...s, ...Object.fromEntries(Object.entries(edits).filter(([, x]) => x !== undefined)) } as SuggestionRow;
  return {
    eventId: `ai-${s.suggestionId}`,
    kind: v.kind,
    teamId: v.teamId,
    memberId: v.memberId ?? "",
    assistMemberId: v.assistMemberId ?? null,
    outcome: v.outcome ?? null,
    minute: v.minute ?? null,
    period: v.period ?? null,
  };
}

/** Did the person change who, what or which team, compared with what was proposed? (Minute alone is not a correction.) */
export function wasCorrected(s: SuggestionRow, edits: SuggestionEdits): boolean {
  return (["kind", "teamId", "memberId", "assistMemberId", "outcome"] as const).some((k) => edits[k] !== undefined && (edits[k] ?? "") !== (s[k] ?? ""));
}

export type AccuracyStats = {
  proposed: number;
  confirmed: number;
  rejected: number;
  /** Confirmed as proposed, without changes. */
  exact: number;
  corrected: number;
  /** Of those decided: how many were right as proposed, 0–100. Null until something has been decided. */
  accuracyPct: number | null;
  /** Same figure split by how sure the AI said it was. */
  byConfidence: { band: string; decided: number; accuracyPct: number | null }[];
};

const BANDS: [string, number, number][] = [["90–100%", 0.9, 1.01], ["70–89%", 0.7, 0.9], ["50–69%", 0.5, 0.7], ["under 50%", 0, 0.5]];
const pct = (n: number, d: number) => (d === 0 ? null : Math.round((n / d) * 1000) / 10);

/** How good a source has been: the figure that decides whether it can ever be trusted to act alone. */
export function accuracyStats(rows: Pick<SuggestionRow, "status" | "confidence" | "corrected">[]): AccuracyStats {
  const decided = rows.filter((r) => r.status !== "proposed");
  const exactOf = (r: { status: string; corrected?: boolean }) => r.status === "confirmed" && !r.corrected;
  const exact = decided.filter(exactOf).length;
  return {
    proposed: rows.length - decided.length,
    confirmed: decided.filter((r) => r.status === "confirmed").length,
    rejected: decided.filter((r) => r.status === "rejected").length,
    exact,
    corrected: decided.filter((r) => r.status === "confirmed" && r.corrected).length,
    accuracyPct: pct(exact, decided.length),
    byConfidence: BANDS.map(([band, lo, hi]) => {
      const inBand = decided.filter((r) => r.confidence >= lo && r.confidence < hi);
      return { band, decided: inBand.length, accuracyPct: pct(inBand.filter(exactOf).length, inBand.length) };
    }),
  };
}
