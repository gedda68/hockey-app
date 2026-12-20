// app/api/admin/season-competitions/[seasonCompetitionId]/route.ts
// Manage a SeasonCompetition lifecycle + configuration (divisions/eligibility source-of-truth).
// PATCH body can carry seasonFormat { legs: 1-4 or null (automatic), finals: none, placings (2/4/6/8 places), a series template, or null (automatic) }: how many times teams meet and what follows the regular season.

import { SeasonFormatInput } from "@/lib/competitions/seasonFormat";
import { PromotionRelegationInput } from "@/lib/competitions/promotionRelegation";
import { KnockoutTieBreakSchema, validKnockoutTieBreak, validLadderOrder } from "@/lib/competitions/tieBreaks";
import { rulesChanged } from "@/lib/competitions/settingsLock";
import { firstDuplicateName } from "@/lib/competitions/duplicates";
import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import {
  requireAnyPermission,
  requirePermission,
  requireResourceAccess,
} from "@/lib/auth/middleware";
import {
  ClubNominatedVenueSchema,
  FinalsSeriesConfigSchema,
  SeasonBlockoutPeriodSchema,
  SeasonCompetitionSchema,
} from "@/lib/db/schemas/competition.schema";
import { AwardsLabelsSchema } from "@/lib/db/schemas/competitionAwards.schema";
import { z, ZodError } from "zod";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { invalidateStandingsBundleCache } from "@/lib/competitions/standingsReadCache";
import {
  adminTelemetryFromRequestLike,
  logAdminTelemetry,
} from "@/lib/observability/adminTelemetry";

type Params = { params: Promise<{ seasonCompetitionId: string }> };

const UpdateSeasonCompetitionSchema = z.object({
  divisions: SeasonCompetitionSchema.shape.divisions.optional(),
  status: SeasonCompetitionSchema.shape.status.optional(),
  resultApprovalRequired:
    SeasonCompetitionSchema.shape.resultApprovalRequired.optional(),
  ladderRules: SeasonCompetitionSchema.shape.ladderRules.optional(),
  /** The bonus goal rule can be switched on or off at any time, even after play has started. */
  bonusGoal: z.boolean().optional(),
  knockoutTieBreak: KnockoutTieBreakSchema.optional(),
  logoUrl: z.union([z.string().max(2048), z.null()]).optional(),
  displayName: z.union([z.string().max(160), z.null()]).optional(),
  homeAndAway: z.boolean().optional(),
  /** How many times teams meet and what finals follow the season. */
  seasonFormat: SeasonFormatInput.optional(),
  /** Optional promotion and relegation between divisions: off unless enabled. */
  promotionRelegation: PromotionRelegationInput.optional(),
  /** Junior formats: players in a side (5 to 11) and the fewest able to take the field (3 up to the side size). null returns to the standard 11 and 7. */
  squadRules: z.union([z.object({ side: z.number().int().min(5).max(11), minToPlay: z.number().int().min(3).max(11) }), z.null()]).optional(),
  /** A carnival: officials who work it that day work only it (see the association's official rules). */
  isTournament: z.boolean().optional(),
  blockoutPeriods: z.array(SeasonBlockoutPeriodSchema).max(40).optional(),
  specialMatchPeriods: z.array(SeasonBlockoutPeriodSchema).max(20).optional(),
  finalsSeries: FinalsSeriesConfigSchema.optional(),
  clubNominatedVenues: z.array(ClubNominatedVenueSchema).max(120).optional(),
  /** Custom display names for standard competition awards (public + admin). */
  awardsLabels: AwardsLabelsSchema.nullable().optional(),
});

const VALID_TRANSITIONS: Record<string, string[]> = {
  draft: ["published", "archived"],
  published: ["draft", "in_progress", "archived"],
  in_progress: ["completed", "archived"],
  completed: ["archived"],
  archived: [],
};

export async function GET(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fixtures", "GET");
  if (areaDenied) return areaDenied;

  const { response } = await requireAnyPermission(request, [
    "competitions.manage",
    "competitions.fixtures",
  ]);
  if (response) return response;

  try {
    const { seasonCompetitionId } = await params;
    const client = await clientPromise;
    const db = client.db(dbName());

    const sc = await db.collection("season_competitions").findOne({
      seasonCompetitionId,
    });
    if (!sc) {
      return NextResponse.json(
        { error: "Season competition not found" },
        { status: 404 },
      );
    }

    const scopeCheck = await requireResourceAccess(
      request,
      "association",
      sc.owningAssociationId,
    );
    if (scopeCheck.response) return scopeCheck.response;

    return NextResponse.json({ ...sc, _id: sc._id?.toString?.() });
  } catch (error: unknown) {
    console.error("GET /api/admin/season-competitions/[id] error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fixtures", "PATCH");
  if (areaDenied) return areaDenied;

  const { user, response } = await requirePermission(
    request,
    "competitions.manage",
  );
  if (response) return response;

  try {
    const { seasonCompetitionId } = await params;
    const body = await request.json();
    const validated = UpdateSeasonCompetitionSchema.parse(body);

    const client = await clientPromise;
    const db = client.db(dbName());

    const existing = await db.collection("season_competitions").findOne({
      seasonCompetitionId,
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Season competition not found" },
        { status: 404 },
      );
    }

    const scopeCheck = await requireResourceAccess(
      request,
      "association",
      existing.owningAssociationId,
    );
    if (scopeCheck.response) return scopeCheck.response;

    const update: Record<string, unknown> = {
      updatedAt: new Date(),
      updatedBy: user.userId,
    };

    if (validated.divisions !== undefined) {
      const dup = firstDuplicateName(validated.divisions.map((d) => d.name));
      if (dup) return NextResponse.json({ error: `Two divisions are called "${dup}"` }, { status: 400 });
      const ids = validated.divisions.map((d) => d.divisionId);
      if (new Set(ids).size !== ids.length) return NextResponse.json({ error: "Two divisions share the same id" }, { status: 400 });
      update.divisions = validated.divisions;
    }
    if (validated.resultApprovalRequired !== undefined)
      update.resultApprovalRequired = validated.resultApprovalRequired;
    if (validated.bonusGoal !== undefined) update.bonusGoal = validated.bonusGoal;
    if (validated.seasonFormat !== undefined) update.seasonFormat = validated.seasonFormat;
    if (validated.promotionRelegation !== undefined) update.promotionRelegation = validated.promotionRelegation;
    if (validated.squadRules !== undefined) {
      if (validated.squadRules !== null && validated.squadRules.minToPlay > validated.squadRules.side) {
        return NextResponse.json({ error: "The fewest able to take the field can't be more than the players in a side." }, { status: 400 });
      }
      update.squadRules = validated.squadRules;
    }
    if (validated.ladderRules !== undefined || validated.knockoutTieBreak !== undefined) {
      const order = validLadderOrder(validated.ladderRules?.tieBreakers ?? existing.ladderRules?.tieBreakers);
      if (!order.ok) return NextResponse.json({ error: order.error }, { status: 400 });
      if (validated.knockoutTieBreak !== undefined) {
        const k = validKnockoutTieBreak(validated.knockoutTieBreak);
        if (!k.ok) return NextResponse.json({ error: k.error }, { status: 400 });
      }
      // Points and tie-breaks are fixed before play starts.
      const exRules = existing.ladderRules ?? SeasonCompetitionSchema.shape.ladderRules.parse(undefined);
      const changed = rulesChanged({ ladderRules: exRules, knockoutTieBreak: existing.knockoutTieBreak }, { ladderRules: validated.ladderRules ?? exRules, knockoutTieBreak: validated.knockoutTieBreak ?? existing.knockoutTieBreak });
      if (changed) {
        const played = await db.collection("league_fixtures").countDocuments({ seasonCompetitionId, resultStatus: { $in: ["submitted", "approved"] } });
        if (played > 0) return NextResponse.json({ error: "The points system and tie-breaks are fixed once play has started." }, { status: 409 });
      }
      if (validated.ladderRules !== undefined) update.ladderRules = validated.ladderRules;
      if (validated.knockoutTieBreak !== undefined) update.knockoutTieBreak = validated.knockoutTieBreak;
    }
    if (validated.logoUrl !== undefined) {
      update.logoUrl =
        validated.logoUrl === null || validated.logoUrl === ""
          ? null
          : validated.logoUrl.trim();
    }
    if (validated.displayName !== undefined) {
      update.displayName =
        validated.displayName === null || validated.displayName === ""
          ? null
          : validated.displayName.trim();
    }
    if (validated.homeAndAway !== undefined) update.homeAndAway = validated.homeAndAway;
    if (validated.isTournament !== undefined) update.isTournament = validated.isTournament;
    if (validated.blockoutPeriods !== undefined)
      update.blockoutPeriods = validated.blockoutPeriods;
    if (validated.specialMatchPeriods !== undefined)
      update.specialMatchPeriods = validated.specialMatchPeriods;
    if (validated.finalsSeries !== undefined) update.finalsSeries = validated.finalsSeries;
    if (validated.clubNominatedVenues !== undefined)
      update.clubNominatedVenues = validated.clubNominatedVenues;

    if (validated.awardsLabels !== undefined) {
      if (validated.awardsLabels === null) {
        update.awardsLabels = null;
      } else {
        const prev =
          (existing as { awardsLabels?: Record<string, string> }).awardsLabels ?? {};
        update.awardsLabels = { ...prev, ...validated.awardsLabels };
      }
    }

    if (validated.status !== undefined) {
      const from = existing.status ?? "draft";
      const to = validated.status;
      const allowed = VALID_TRANSITIONS[from] ?? [];
      if (from !== to && !allowed.includes(to)) {
        return NextResponse.json(
          { error: `Cannot transition seasonCompetition from "${from}" to "${to}"` },
          { status: 409 },
        );
      }
      update.status = to;
    }

    await db.collection("season_competitions").updateOne(
      { seasonCompetitionId },
      { $set: update },
    );

    const updated = await db.collection("season_competitions").findOne({
      seasonCompetitionId,
    });

    invalidateStandingsBundleCache(seasonCompetitionId);

    await logPlatformAudit({
      userId: user.userId,
      userEmail: user.email,
      category: "season_competition",
      action: "patch",
      resourceType: "season_competition",
      resourceId: seasonCompetitionId,
      summary: `Updated season competition (${Object.keys(validated).join(", ")})`,
      before: {
        status: existing.status,
        divisions: existing.divisions,
        resultApprovalRequired: existing.resultApprovalRequired,
        bonusGoal: existing.bonusGoal ?? false,
        ladderRules: existing.ladderRules,
        logoUrl: (existing as { logoUrl?: unknown }).logoUrl,
        displayName: (existing as { displayName?: unknown }).displayName,
        homeAndAway: (existing as { homeAndAway?: unknown }).homeAndAway,
        blockoutPeriods: (existing as { blockoutPeriods?: unknown }).blockoutPeriods,
        specialMatchPeriods: (existing as { specialMatchPeriods?: unknown }).specialMatchPeriods,
        finalsSeries: (existing as { finalsSeries?: unknown }).finalsSeries,
        clubNominatedVenues: (existing as { clubNominatedVenues?: unknown })
          .clubNominatedVenues,
      },
      after: {
        status: updated?.status,
        divisions: updated?.divisions,
        resultApprovalRequired: updated?.resultApprovalRequired,
        bonusGoal: updated?.bonusGoal ?? false,
        ladderRules: updated?.ladderRules,
        logoUrl: (updated as { logoUrl?: unknown } | null)?.logoUrl,
        displayName: (updated as { displayName?: unknown } | null)?.displayName,
        homeAndAway: (updated as { homeAndAway?: unknown } | null)?.homeAndAway,
        blockoutPeriods: (updated as { blockoutPeriods?: unknown } | null)?.blockoutPeriods,
        specialMatchPeriods: (updated as { specialMatchPeriods?: unknown } | null)
          ?.specialMatchPeriods,
        finalsSeries: (updated as { finalsSeries?: unknown } | null)?.finalsSeries,
        clubNominatedVenues: (updated as { clubNominatedVenues?: unknown } | null)
          ?.clubNominatedVenues,
      },
      metadata: { owningAssociationId: existing.owningAssociationId },
    });

    logAdminTelemetry("admin.season_competitions.patch", {
      ...adminTelemetryFromRequestLike({
        hostHeader:
          request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
        pathname: new URL(request.url).pathname,
        method: request.method,
      }),
      userId: user.userId,
      role: user.role,
      associationId: user.associationId ?? null,
      clubId: user.clubId ?? null,
      seasonCompetitionId,
      owningAssociationId: String(existing.owningAssociationId ?? ""),
      fields: Object.keys(validated).join(","),
      statusFrom: String(existing.status ?? ""),
      statusTo:
        validated.status !== undefined ? String(validated.status ?? "") : null,
    });

    return NextResponse.json({ ...updated, _id: updated?._id?.toString?.() });
  } catch (error: unknown) {
    console.error("PATCH /api/admin/season-competitions/[id] error:", error);
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}

