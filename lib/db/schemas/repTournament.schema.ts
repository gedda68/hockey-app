// D1 — Representative tournament host: association vs club + branding association for RBAC.

import { KnockoutTieBreakSchema } from "@/lib/competitions/tieBreaks";
import { PointsSystemSchema } from "@/lib/competitions/pointsSystem";
import { z } from "zod";
import { AwardsLabelsSchema } from "@/lib/db/schemas/competitionAwards.schema";

export const TournamentHostTypeSchema = z.enum(["association", "club"]);

/** D2 — Who may enter, caps, deadlines, team entry fee (cents). */
export const TournamentEntryEligibilitySchema = z.enum([
  /** Clubs whose `parentAssociationId` matches tournament `brandingAssociationId`. */
  "branding_association_clubs",
  /** `hostType` must be `association`; club parent must match `hostId`. */
  "host_association_clubs",
  /** `hostType` must be `club`; only that club's teams. */
  "host_club_only",
  /** Only clubs listed in `allowedClubIds`. */
  "explicit_clubs",
]);

export const TournamentEntryRulesSchema = z
  .object({
    entryEligibility: TournamentEntryEligibilitySchema.default(
      "branding_association_clubs",
    ),
    allowedClubIds: z.array(z.string().min(1)).max(500).optional().default([]),
    maxTeams: z.union([z.number().int().positive().max(5000), z.null()]).optional(),
    /** Inclusive start (YYYY-MM-DD or ISO); null clears. */
    entryOpensAt: z.union([z.string().min(4), z.null()]).optional(),
    /** Inclusive last day entries accepted (calendar date). */
    entryClosesAt: z.union([z.string().min(4), z.null()]).optional(),
    /** Last day a team may withdraw (calendar date). */
    withdrawalDeadline: z.union([z.string().min(4), z.null()]).optional(),
    /** Suggested team entry fee in cents (optional seed on team entry create). */
    entryFeeCents: z.number().int().nonnegative().max(1_000_000_000).nullable().optional(),
    /** Goals the forfeiting team is recorded as conceding when a match is forfeited. */
    forfeitGoalsConceded: z.number().int().min(0).max(20).optional(),
    /** Withdrawing a team within this many days of the start is fined (the fine is set below; 0 days turns it off). */
    lateWithdrawalDays: z.number().int().min(0).max(60).optional(),
    lateWithdrawalFineCents: z.number().int().nonnegative().max(1_000_000_00).optional(),
    /** Associations that must each nominate teams, and how many at least. */
    participatingAssociationIds: z.array(z.string().min(1)).max(200).optional(),
    minTeamsPerAssociation: z.number().int().min(0).max(20).optional(),
    /** Players in a team need not be known until this many days before the start. */
    playersDueDaysBefore: z.number().int().min(0).max(60).optional(),
    /** A social tournament: nominations, player lists and late-withdrawal fines are not enforced. */
    social: z.boolean().optional(),
    /** Players a team needs to take the field (11 for field hockey, 6 for indoor). */
    playersRequired: z.number().int().min(1).max(30).optional(),
    /** Registered players a team needs once the tournament is under way, or it forfeits (7 field, 4 indoor). */
    minPlayersToPlay: z.number().int().min(1).max(30).optional(),
    /** Once the tournament has started, a team below the minimum forfeits its matches. */
    enforceFullComplement: z.boolean().optional(),
    /** The association that invoices fines (the parent body, e.g. the state association). Defaults to the tournament's branding or host association. */
    fineIssuerAssociationId: z.string().max(100).optional(),
    /** Players can be changed up to the start date; after the due date a reason is required. */
    allowPlayerChanges: z.boolean().optional(),
  })
  .strict();

export const RepTournamentHostFieldsSchema = z.object({
  hostType: TournamentHostTypeSchema,
  hostId: z.string().min(1),
  /**
   * Association used for branding and parent-level RBAC. Defaults: association host → hostId;
   * club host → club.parentAssociationId (must match if explicitly sent).
   */
  brandingAssociationId: z.string().min(1).optional(),
});

export const CreateRepTournamentBodySchema = z
  .object({
    season: z.string().min(1),
    ageGroup: z.string().min(1),
    gender: z.enum(["male", "female", "mixed"]).optional(),
    title: z.string().min(1),
    startDate: z.string().min(1),
    endDate: z.string().min(1),
    location: z.string().min(1),
    additionalInfo: z.string().optional(),
    nominationFee: z.number().nonnegative().optional(),
    minAge: z.number().int().min(5).max(99).nullable().optional(),
    maxAge: z.number().int().min(5).max(99).nullable().optional(),
    hostType: TournamentHostTypeSchema.optional(),
    hostId: z.string().min(1).optional(),
    brandingAssociationId: z.string().min(1).optional(),
    entryRules: TournamentEntryRulesSchema.optional(),
    /** Ladder points awarded in pools (win/draw/loss, shootout and forfeit points). */
    pointsSystem: PointsSystemSchema.optional(),
    /** Ladder tie-breaks in order (points first). */
    ladderOrder: z.array(z.enum(["points", "gd", "h2h", "gf"])).min(1).max(4).optional(),
    /** How a drawn final or cross-over is settled (stages in order). */
    knockoutTieBreak: KnockoutTieBreakSchema.optional(),
    /** When true, rep fixture results stay `submitted` until `results.approve`. */
    resultApprovalRequired: z.boolean().optional(),
    /** Optional "bonus goal" rule (see lib/competitions/bonusGoal.ts). Can be switched on or off at any time. */
    bonusGoal: z.boolean().optional(),
    /** Declared champion (`team_tournament_entries.entryId`); null clears. */
    championEntryId: z.union([z.string().min(1), z.null()]).optional(),
    /** Denormalised for public display; set when `championEntryId` is saved. */
    championTeamName: z.union([z.string().min(1).max(200), z.null()]).optional(),
    /** Custom display names for standard competition awards (public + admin). */
    awardsLabels: AwardsLabelsSchema.optional(),
  })
  .strict();

export const PatchRepTournamentBodySchema = CreateRepTournamentBodySchema.partial();

export type TournamentHostType = z.infer<typeof TournamentHostTypeSchema>;
