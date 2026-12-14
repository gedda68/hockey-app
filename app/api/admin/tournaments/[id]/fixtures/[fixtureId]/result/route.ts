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
import { applyFinalOutcome, isDeclaredDraw } from "@/lib/competitions/finalOutcomeApply";
import { DRAWN_FINAL_MESSAGE, drawnFinalNeedsWinner, isFinalsFixture, takersFor } from "@/lib/competitions/finalsDecision";
import { forfeitScores, suspendedSideOf, type TeamSuspension } from "@/lib/competitions/suspensions";
import { effectiveEntryRules, forfeitsForSquad, type RepTournamentDoc } from "@/lib/tournaments/tournamentEntryRules";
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
    /** A game scored live is finalised once both teams have checked its details; an administrator can finalise without that, with a reason. */
    confirmationOverride: z.string().trim().min(5).max(300).optional(),
    correctionReason: z.string().max(2000).optional(),
    replayOfFixtureId: z.string().min(1).nullable().optional(),
    /** A level knockout match settled on a shootout: goals from the first round, then sudden-death pairs. */
    /** Goals in each extra-time period played after a level full time, in order. */
    extraTime: z.array(z.object({ home: z.number().int().min(0), away: z.number().int().min(0) })).max(30).optional(),
    /** Declare a level placing game a draw (time constraints etc.): both teams take the higher position. */
    declareDraw: z.object({ reason: z.string().max(300) }).optional(),
    shootoutRounds: z.object({ first: z.object({ home: z.number().int().min(0), away: z.number().int().min(0) }), suddenDeath: z.array(z.object({ home: z.boolean(), away: z.boolean() })).max(50) }).optional(),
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
    if (fixture.liveScored === true) {
      const c = (fixture.confirmations ?? {}) as { home?: unknown; away?: unknown };
      if (!(c.home && c.away) && !body.confirmationOverride) {
        return NextResponse.json({ error: "Both teams need to check the game's details before it is finalised. A manager, coach or another person from each team confirms them on the scoring screen.", code: "needs_confirmation" }, { status: 409 });
      }
    }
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
    // Once the tournament is under way the official minimum applies: a team with fewer registered players than that forfeits.
    {
      const r = effectiveEntryRules(tournament as unknown as RepTournamentDoc);
      const start = String(tournament.startDate ?? "");
      if (start && body.result.resultType !== "forfeit") {
        const entries = (await db.collection("team_tournament_entries").find({ tournamentId, entryId: { $in: [String(homeEntryId), String(awayEntryId)] } }, { projection: { entryId: 1, teamName: 1, attendingMemberIds: 1 } }).toArray()) as unknown as { entryId: string; teamName?: string; attendingMemberIds?: string[] }[];
        const short = entries.filter((e) => forfeitsForSquad(r, start, e.attendingMemberIds?.length ?? 0));
        if (short.length === 2) {
          return NextResponse.json({ error: `Both teams have fewer than the ${r.minPlayersToPlay} registered players needed to play. Record this match by hand once it is sorted out.`, code: "both_short" }, { status: 409 });
        }
        if (short.length === 1) {
          const e = short[0];
          body.result = { ...body.result, resultType: "forfeit", forfeitingTeamId: e.entryId, homeScore: null, awayScore: null, notes: `${body.result.notes ? `${body.result.notes} ` : ""}Forfeit: ${e.teamName ?? "team"} had ${e.attendingMemberIds?.length ?? 0} registered players; ${r.minPlayersToPlay} are needed to play.`.trim() };
        }
      }
    }
    // A team under a decided suspension forfeits its matches in that period.
    {
      const fx = { fixtureId, scheduledStart: (fixture.scheduledStart as string | null | undefined) ?? null };
      const hit = await suspendedSideOf(tournament.teamSuspensions as TeamSuspension[] | undefined, fx, [String(homeEntryId), String(awayEntryId)], async (teamId) =>
        (await db.collection("rep_tournament_fixtures").find({ tournamentId, status: { $ne: "cancelled" }, $or: [{ homeEntryId: teamId }, { awayEntryId: teamId }] }, { projection: { fixtureId: 1, scheduledStart: 1 } }).limit(500).toArray()) as unknown as { fixtureId: string; scheduledStart?: string | null }[]);
      if (hit) {
        const scores = forfeitScores(hit.teamId, String(homeEntryId), hit.goalsConceded ?? effectiveEntryRules(tournament as unknown as RepTournamentDoc).forfeitGoalsConceded);
        body.result = { ...body.result, ...(scores ?? { homeScore: null, awayScore: null }), resultType: "forfeit", forfeitingTeamId: hit.teamId, notes: `${body.result.notes ? `${body.result.notes} ` : ""}Forfeit: team suspended (${hit.reason}).`.trim() };
      }
    }
    const incoming = body.result;
    if (incoming.resultType === "forfeit" && incoming.forfeitingTeamId && incoming.homeScore == null && incoming.awayScore == null) {
      const rules = effectiveEntryRules(tournament as unknown as RepTournamentDoc);
      const scores = forfeitScores(incoming.forfeitingTeamId, String(homeEntryId), rules.forfeitGoalsConceded);
      if (scores) body.result = { ...incoming, ...scores };
    }

    // A knockout match that is level has to be settled: shootout of the set number each, then sudden death one for one.
    let shootoutDetail: Record<string, unknown> | undefined;
    let finalDecision: unknown;
    if (isFinalsFixture(fixture as Record<string, unknown>)) {
      const applied = applyFinalOutcome({ fixture: fixture as Record<string, unknown>, result: body.result as Record<string, unknown>, knockoutTieBreak: tournament.knockoutTieBreak, takers: takersFor(tournament.knockoutTieBreak), extraTime: body.extraTime, shootoutRounds: body.shootoutRounds, declareDraw: body.declareDraw ?? null });
      if (!applied.ok) return NextResponse.json({ error: applied.error, code: "bad_final_outcome" }, { status: 400 });
      body.result = applied.result as typeof body.result;
      finalDecision = applied.decision;
      shootoutDetail = applied.shootoutDetail;
    }
    const mergedResult = mergeResultPatch(
      fixture.result as Record<string, unknown> | null | undefined,
      body.result,
    );

    if ((nextStatus === "submitted" || nextStatus === "approved") && isFinalsFixture(fixture as Record<string, unknown>) && drawnFinalNeedsWinner(mergedResult as Record<string, unknown>) && !isDeclaredDraw(finalDecision === undefined ? fixture.finalDecision : finalDecision)) {
      return NextResponse.json({ error: DRAWN_FINAL_MESSAGE, code: "drawn_final", takers: takersFor(tournament.knockoutTieBreak) }, { status: 409 });
    }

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
      ...(fixture.liveScored === true && body.confirmationOverride ? { confirmationOverride: { reason: body.confirmationOverride, by: user.userId, at: new Date().toISOString() } } : {}),
      result: mergedResult,
      resultStatus: nextStatus,
      ...(shootoutDetail ? { shootoutDetail } : {}),
      ...(finalDecision !== undefined ? { finalDecision } : {}),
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
