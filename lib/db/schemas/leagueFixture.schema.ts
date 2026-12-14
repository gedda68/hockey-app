// lib/db/schemas/leagueFixture.schema.ts
// League fixtures: scheduling, venue, publish to public (E2).

import { hasDuration, isCard, isTeamEvent } from "@/lib/competitions/eventKinds";
import { z } from "zod";

export const FixtureMatchStatusSchema = z.enum([
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
  "postponed",
]);

export const FixtureResultTypeSchema = z.enum([
  "normal",
  "forfeit",
  "abandoned",
]);

export const FixtureResultStatusSchema = z.enum([
  "draft",
  "submitted",
  "approved",
  "rejected",
]);

/** ISO 8601 datetime string or null to clear. */
const IsoOrNull = z.union([z.string().min(1), z.null()]);

export const UmpireAllocationStatusSchema = z.enum([
  "assigned",
  "accepted",
  "declined",
]);

/** On-field events for player-level stats (E6). */
export const FixtureMatchEventKindSchema = z.enum([
  "goal",
  "penalty_stroke_goal",
  "penalty_stroke_miss",
  "shootout_goal",
  "shootout_miss",
  "bonus_goal",
  "bonus_miss",
  "green_card",
  "yellow_card",
  "red_card",
  "gk_save",
  "penalty_corner",
  "long_corner",
  "circle_entry",
]);

export const PenaltyCornerOutcomeSchema = z.enum([
  "goal",
  "saved",
  "missed",
  "cleared",
  "short_corner_lost",
]);

export const FixtureMatchEventSchema = z
  .object({
    eventId: z.string().min(1).optional(),
    kind: FixtureMatchEventKindSchema,
    teamId: z.string().min(1),
    /** Required for every kind except penalty_corner, which belongs to the team. */
    memberId: z.string().default(""),
    assistMemberId: z.string().min(1).nullable().optional(),
    /** Goals and penalty strokes: where it came from. A bonus attempt follows only a goal from "field" play (never a penalty corner). */
    origin: z.enum(["field", "penalty_corner"]).nullable().optional(),
    /** Bonus attempts only: the goal (or stroke) event this attempt follows. */
    forEventId: z.string().min(1).nullable().optional(),
    /** Shootout and bonus attempts only: the keeper the shooter faced. */
    goalkeeperMemberId: z.string().min(1).nullable().optional(),
    /** Penalty corner events only. */
    outcome: PenaltyCornerOutcomeSchema.nullable().optional(),
    /** Green and yellow cards only: minutes off the field. */
    durationMinutes: z.number().int().min(1).max(60).nullable().optional(),
    /** Cards only: why it was given. */
    reason: z.string().trim().max(200).nullable().optional(),
    period: z.number().int().min(1).max(99).nullable().optional(),
    minute: z.number().int().min(0).max(150).nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
  })
  .strict()
  .superRefine((e, ctx) => {
    if (!isTeamEvent(e.kind) && !e.memberId) {
      ctx.addIssue({
        code: "custom",
        message: "memberId is required",
        path: ["memberId"],
      });
    }
    if (e.kind !== "penalty_corner" && e.outcome != null) {
      ctx.addIssue({
        code: "custom",
        message: "outcome is only valid for penalty corner events",
        path: ["outcome"],
      });
    }
    if (isTeamEvent(e.kind) && (e.memberId || e.assistMemberId)) {
      ctx.addIssue({
        code: "custom",
        message: "A corner belongs to the team, so it has no player",
        path: ["memberId"],
      });
    }
    if (e.reason && !isCard(e.kind)) {
      ctx.addIssue({
        code: "custom",
        message: "reason is only valid for card events",
        path: ["reason"],
      });
    }
    if (e.durationMinutes != null && !hasDuration(e.kind)) {
      ctx.addIssue({
        code: "custom",
        message: "durationMinutes is only valid for green and yellow cards",
        path: ["durationMinutes"],
      });
    }
    if (e.kind !== "goal" && e.assistMemberId != null && e.assistMemberId !== undefined) {
      ctx.addIssue({
        code: "custom",
        message: "assistMemberId is only valid for field-goal events (kind=goal)",
        path: ["assistMemberId"],
      });
    }
    if (e.origin != null && e.kind !== "goal" && e.kind !== "penalty_stroke_goal" && e.kind !== "penalty_stroke_miss") {
      ctx.addIssue({ code: "custom", message: "origin is only valid for goals and penalty strokes", path: ["origin"] });
    }
    if (e.forEventId != null && e.kind !== "bonus_goal" && e.kind !== "bonus_miss") {
      ctx.addIssue({ code: "custom", message: "forEventId is only valid for bonus attempts", path: ["forEventId"] });
    }
    if (
      e.goalkeeperMemberId != null &&
      e.kind !== "shootout_goal" &&
      e.kind !== "shootout_miss" &&
      e.kind !== "bonus_goal" &&
      e.kind !== "bonus_miss"
    ) {
      ctx.addIssue({
        code: "custom",
        message: "goalkeeperMemberId is only valid for shootout and bonus attempts",
        path: ["goalkeeperMemberId"],
      });
    }
  });

export const PatchMatchEventsBodySchema = z
  .object({
    events: z.array(FixtureMatchEventSchema).max(200),
    /** When true, skip roster membership checks (emergency / guest players). */
    skipRosterValidation: z.boolean().optional(),
  })
  .strict();

/** Umpire slots on a fixture (public fixtures / MatchList). */
export const FixtureUmpireSlotSchema = z
  .object({
    umpireType: z.string().min(1),
    umpireId: z.string().min(1),
    /** Tier/code used with association umpire payment schedule (e.g. level_2, national). */
    qualificationTier: z.string().min(1).nullable().optional(),
    /** F3 allocation workflow (optional; defaults to assigned when umpires are set). */
    allocationStatus: UmpireAllocationStatusSchema.optional(),
    dateAllocated: z.string().optional(),
    dateAccepted: z.string().nullable().optional(),
    dateDeclined: z.string().nullable().optional(),
    /** When an offer/assignment notification was sent (integrate email/push later). */
    dateNotified: z.string().nullable().optional(),
    dateUpdated: z.string().optional(),
    /** Whether they turned up, confirmed by the association. A no-show is not paid. */
    /** For technical official slots: the role from the association's technical roles list. */
    roleKey: z.string().min(1).max(80).optional(),
    attendance: z.enum(["attended", "no_show"]).optional(),
    attendanceAt: z.string().optional(),
    attendanceBy: z.string().optional(),
    /**
     * F2: acknowledge conflict-of-interest or availability block when no suitable
     * alternative umpire exists (requires `coiOverrideReason`).
     */
    coiOverride: z.boolean().optional(),
    coiOverrideReason: z.string().min(15).max(1000).optional(),
    /**
     * F3 follow-up: standby / reserve umpire — excluded from COI and availability blocks.
     */
    isStandby: z.boolean().optional().default(false),
  })
  .superRefine((slot, ctx) => {
    if (slot.coiOverride && !slot.coiOverrideReason?.trim()) {
      ctx.addIssue({
        code: "custom",
        message: "coiOverrideReason is required (min 15 chars) when coiOverride is true",
        path: ["coiOverrideReason"],
      });
    }
  });

export const LeagueFixtureSchema = z.object({
  fixtureId: z.string().min(1),
  seasonCompetitionId: z.string().min(1),
  competitionId: z.string().min(1),
  owningAssociationId: z.string().min(1),
  round: z.number().int().min(1),
  homeTeamId: z.string().min(1),
  awayTeamId: z.string().min(1),
  status: FixtureMatchStatusSchema.default("scheduled"),

  venueId: z.string().min(1).nullable().optional(),
  venueName: z.string().min(1).nullable().optional(),
  /** Epic V2 — pitch within `association_venues` (must belong to the same association as the fixture). */
  pitchId: z.string().min(1).nullable().optional(),
  addressLine: z.string().nullable().optional(),
  scheduledStart: z.string().nullable().optional(),
  scheduledEnd: z.string().nullable().optional(),
  timezone: z.string().nullable().optional(),

  published: z.boolean().default(false),
  publishedAt: z.string().nullable().optional(),

  result: z
    .object({
      resultType: FixtureResultTypeSchema.default("normal"),
      homeScore: z.number().int().min(0).nullable().optional(),
      awayScore: z.number().int().min(0).nullable().optional(),
      shootoutHomeScore: z.number().int().min(0).nullable().optional(),
      shootoutAwayScore: z.number().int().min(0).nullable().optional(),
      forfeitingTeamId: z.string().min(1).nullable().optional(),
      notes: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  resultStatus: FixtureResultStatusSchema.nullable().optional(),
  resultSubmittedAt: z.string().nullable().optional(),
  resultSubmittedBy: z.string().nullable().optional(),
  resultApprovedAt: z.string().nullable().optional(),
  resultApprovedBy: z.string().nullable().optional(),

  /** Optional link to legacy demo JSON `umpire-allocations.json` matchId. */
  legacyMatchId: z.string().nullable().optional(),
  /** Umpires allocated to this fixture (live data). */
  umpires: z.array(FixtureUmpireSlotSchema).nullable().optional(),
  /** Match tier for honoraria lookup (association-defined codes, e.g. league, finals). */
  matchLevel: z.string().min(1).optional(),

  /** Player-attributed events (goals, cards). Shown publicly when the fixture result is visible (E6). */
  matchEvents: z.array(FixtureMatchEventSchema).nullable().optional(),

  createdAt: z.string(),
  createdBy: z.string().optional(),
  updatedAt: z.string().optional(),
  updatedBy: z.string().optional(),
});

export type LeagueFixture = z.infer<typeof LeagueFixtureSchema>;

export const PatchLeagueFixtureBodySchema = z
  .object({
    venueId: z.string().min(1).nullable().optional(),
    venueName: z.string().min(1).nullable().optional(),
    pitchId: z.string().min(1).nullable().optional(),
    addressLine: z.string().nullable().optional(),
    scheduledStart: IsoOrNull.optional(),
    scheduledEnd: IsoOrNull.optional(),
    timezone: z.string().nullable().optional(),
    published: z.boolean().optional(),
    status: FixtureMatchStatusSchema.optional(),
    legacyMatchId: z.string().min(1).nullable().optional(),
    umpires: z.array(FixtureUmpireSlotSchema).nullable().optional(),
    matchLevel: z.union([z.string().min(1), z.null()]).optional(),
    /**
     * When true with `umpires`, send assignment emails to officials with member emails (F3 follow-up).
     */
    notifyAssignedUmpires: z.boolean().optional(),
    /**
     * J1 — When true, notify on schedule/venue change (published fixture, diff detected).
     * Admin emails: `scheduleChangeNotifyEmails` (optional; can be empty when fans-only).
     * Fan emails/push: merged server-side from followed teams (B3).
     */
    notifyScheduleChange: z.boolean().optional(),
    /** Why the match was postponed, cancelled or moved. Shown in the notice to players, officials and followers. */
    disruptionReason: z.enum(["weather", "lightning", "heat", "ground_unfit", "other"]).optional(),
    disruptionNote: z.string().max(300).optional(),
    scheduleChangeNotifyEmails: z.array(z.string().email()).max(10).optional(),
  })
  .strict()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "At least one field is required",
  })
  .refine(
    (data) => !data.notifyAssignedUmpires || data.umpires !== undefined,
    {
      message: "notifyAssignedUmpires requires umpires in the same request",
      path: ["notifyAssignedUmpires"],
    },
  );

export type PatchLeagueFixtureBody = z.infer<typeof PatchLeagueFixtureBodySchema>;
export type FixtureMatchEvent = z.infer<typeof FixtureMatchEventSchema>;
export type PatchMatchEventsBody = z.infer<typeof PatchMatchEventsBodySchema>;
