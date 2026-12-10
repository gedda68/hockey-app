// PATCH — rep tournament fixture result (D4; mirrors league result shape, auto-approve for host).

import { areaGuard } from "@/lib/access/enforce";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { ZodError } from "zod";
import { z } from "zod";
import clientPromise from "@/lib/mongodb";
import { requirePermission } from "@/lib/auth/middleware";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import {
  requireRepTournamentResourceAccess,
  type RepTournamentHostDoc,
} from "@/lib/auth/repTournamentScope";
import {
  FixtureResultStatusSchema,
  FixtureResultTypeSchema,
} from "@/lib/db/schemas/leagueFixture.schema";
import { forfeitScores } from "@/lib/competitions/suspensions";
import { effectiveEntryRules, playersDueDate, todayCalendarKey, type RepTournamentDoc } from "@/lib/tournaments/tournamentEntryRules";
import {
  evaluateResultCorrectionPolicy,
  mergeResultPatch,
  normalizeResultForCompare,
  parsePriorResult,
} from "@/lib/competitions/resultCorrection";

function buildFilter(id: string) {
  return ObjectId.isValid(id)
    ? { _id: new ObjectId(id) }
    : { tournamentId: id };
}

function serialize(doc: Record<string, unknown>) {
  return { ...doc, _id: (doc._id as { toString: () => string } | undefined)?.toString?.() };
}

const BodySchema = z
  .object({
    result: z.object({
      resultType: FixtureResultTypeSchema.optional(),
      homeScore: z.number().int().min(0).nullable().optional(),
      awayScore: z.number().int().min(0).nullable().optional(),
      shootoutHomeScore: z.number().int().min(0).nullable().optional(),
      shootoutAwayScore: z.number().int().min(0).nullable().optional(),
      forfeitingTeamId: z.string().min(1).nullable().optional(),
      notes: z.string().nullable().optional(),
    }),
    status: FixtureResultStatusSchema.optional(),
    setMatchStatusCompleted: z.boolean().optional(),
    correctionReason: z.string().max(2000).optional(),
    replayOfFixtureId: z.string().min(1).nullable().optional(),
  })
  .strict();

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; fixtureId: string }> },
) {
  const areaDenied = await areaGuard("competitions", "PATCH");
  if (areaDenied) return areaDenied;

  const { user, response } = await requirePermission(request, "selection.manage");
  if (response) return response;
  try {
    const { id, fixtureId } = await params;
    const body = BodySchema.parse(await request.json());

    const client = await clientPromise;
    const db = client.db(dbName());
    const tournament = await db.collection("rep_tournaments").findOne(buildFilter(id));
    if (!tournament) {
      return NextResponse.json({ error: "Tournament not found" }, { status: 404 });
    }
    const scope = await requireRepTournamentResourceAccess(
      request,
      tournament as RepTournamentHostDoc,
    );
    if (scope.response) return scope.response;

    const tournamentId = String(tournament.tournamentId ?? id);
    const fixture = await db.collection("rep_tournament_fixtures").findOne({
      tournamentId,
      fixtureId,
    });
    if (!fixture) {
      return NextResponse.json({ error: "Fixture not found" }, { status: 404 });
    }

    const requiresApproval = Boolean(tournament.resultApprovalRequired);
    const perms = user.permissions as string[];
    const hasApprovePermission =
      perms.includes("results.approve") || perms.includes("selection.manage");

    const homeEntryId = fixture.homeEntryId as string | null | undefined;
    const awayEntryId = fixture.awayEntryId as string | null | undefined;
    if (homeEntryId == null || awayEntryId == null) {
      return NextResponse.json(
        {
          error:
            "Both home and away team slots must be resolved (entry ids assigned) before entering a result.",
        },
        { status: 400 },
      );
    }

    const defaultStatus = requiresApproval ? "submitted" : "approved";
    const nextStatus = body.status ?? defaultStatus;

    if (nextStatus === "approved" && requiresApproval && !hasApprovePermission) {
      return NextResponse.json(
        { error: "Forbidden - Result approval required" },
        { status: 403 },
      );
    }
    // A forfeit is recorded with the number of goals the tournament says the forfeiting team concedes, unless scores are given.
    // A team short of the full squad after the player list was due cannot take the field: it forfeits.
    {
      const r = effectiveEntryRules(tournament as unknown as RepTournamentDoc);
      const start = String(tournament.startDate ?? "");
      if (!r.social && r.enforceFullComplement && start && todayCalendarKey() > playersDueDate(start, r.playersDueDaysBefore) && body.result.resultType !== "forfeit") {
        const entries = (await db.collection("team_tournament_entries").find({ tournamentId, entryId: { $in: [String(homeEntryId), String(awayEntryId)] } }, { projection: { entryId: 1, teamName: 1, attendingMemberIds: 1 } }).toArray()) as unknown as { entryId: string; teamName?: string; attendingMemberIds?: string[] }[];
        const short = entries.filter((e) => (e.attendingMemberIds?.length ?? 0) < r.playersRequired);
        if (short.length === 2) {
          return NextResponse.json({ error: `Both teams are short of the full squad of ${r.playersRequired}. Record this match by hand once it is sorted out.`, code: "both_short" }, { status: 409 });
        }
        if (short.length === 1) {
          const e = short[0];
          body.result = { ...body.result, resultType: "forfeit", forfeitingTeamId: e.entryId, homeScore: null, awayScore: null, notes: `${body.result.notes ? `${body.result.notes} ` : ""}Forfeit: ${e.teamName ?? "team"} had ${e.attendingMemberIds?.length ?? 0} of the ${r.playersRequired} players needed to take the field.`.trim() };
        }
      }
    }
    const incoming = body.result;
    if (incoming.resultType === "forfeit" && incoming.forfeitingTeamId && incoming.homeScore == null && incoming.awayScore == null) {
      const rules = effectiveEntryRules(tournament as unknown as RepTournamentDoc);
      const scores = forfeitScores(incoming.forfeitingTeamId, String(homeEntryId), rules.forfeitGoalsConceded);
      if (scores) body.result = { ...incoming, ...scores };
    }

    const mergedResult = mergeResultPatch(
      fixture.result as Record<string, unknown> | null | undefined,
      body.result,
    );

    const correctionCheck = evaluateResultCorrectionPolicy({
      priorStatus: fixture.resultStatus as string | undefined,
      priorResultRaw: fixture.result,
      mergedResult,
      nextStatus,
      correctionReason: body.correctionReason,
      hasApprovePermission,
    });
    if (!correctionCheck.ok) {
      return NextResponse.json(
        { error: correctionCheck.error },
        { status: correctionCheck.status },
      );
    }

    const prior = parsePriorResult(fixture.result);
    const priorNorm = prior ? normalizeResultForCompare(prior) : null;
    const mergedNorm = normalizeResultForCompare(mergedResult);
    const resultBodyChanged = priorNorm !== mergedNorm;
    const priorStatusStr = (fixture.resultStatus as string | undefined) ?? null;
    const statusChanged = priorStatusStr !== nextStatus;
    const isCorrection = resultBodyChanged || statusChanged;

    const nowIso = new Date().toISOString();
    const $set: Record<string, unknown> = {
      result: mergedResult,
      resultStatus: nextStatus,
      updatedAt: nowIso,
      updatedBy: user.userId,
    };

    if (nextStatus === "submitted") {
      $set.resultSubmittedAt = nowIso;
      $set.resultSubmittedBy = user.userId;
    }

    if (nextStatus === "approved") {
      $set.resultApprovedAt = nowIso;
      $set.resultApprovedBy = user.userId;
      if (body.setMatchStatusCompleted !== false) {
        $set.status = "completed";
      }
    }

    if (nextStatus === "rejected") {
      $set.resultApprovedAt = null;
      $set.resultApprovedBy = null;
    }

    await db.collection("rep_tournament_fixtures").updateOne(
      { tournamentId, fixtureId },
      { $set },
    );

    const updated = await db.collection("rep_tournament_fixtures").findOne({
      tournamentId,
      fixtureId,
    });

    await logPlatformAudit({
      userId: user.userId,
      userEmail: user.email,
      category: "result",
      action: "rep_fixture_result_patch",
      resourceType: "rep_tournament_fixture",
      resourceId: fixtureId,
      summary: isCorrection
        ? `Rep result correction (${nextStatus})`
        : `Rep result (${nextStatus})`,
      before: {
        result: fixture.result ?? null,
        resultStatus: fixture.resultStatus ?? null,
      },
      after: {
        result: updated?.result ?? null,
        resultStatus: updated?.resultStatus ?? null,
      },
      metadata: {
        tournamentId,
        requiresApproval,
        isCorrection,
        resultBodyChanged,
        statusChanged,
        correctionReason: body.correctionReason?.trim() || undefined,
        replayOfFixtureId: body.replayOfFixtureId ?? undefined,
      },
    });

    return NextResponse.json(serialize(updated as Record<string, unknown>));
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 },
      );
    }
    console.error("PATCH rep fixture result error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
