// PATCH /api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/result
// Result entry + (optional) approval workflow (E3, E7, E8).

import { seasonLockedResponse } from "@/lib/season/lock";
import { dbName } from "@/lib/dbName";
import { scopeGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { z, ZodError } from "zod";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import {
  FixtureResultStatusSchema,
  FixtureResultTypeSchema,
} from "@/lib/db/schemas/leagueFixture.schema";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import {
  evaluateResultCorrectionPolicy,
  mergeResultPatch,
  normalizeResultForCompare,
  parsePriorResult,
} from "@/lib/competitions/resultCorrection";
import { applyFinalOutcome, isDeclaredDraw } from "@/lib/competitions/finalOutcomeApply";
import { DRAWN_FINAL_MESSAGE, drawnFinalNeedsWinner, isFinalsFixture, takersFor } from "@/lib/competitions/finalsDecision";
import { forfeitScores, suspensionCovering, type TeamSuspension } from "@/lib/competitions/suspensions";
import { createPayLinesForFixture } from "@/lib/officiating/autoPayLines";
import { runAfter } from "@/lib/notifications/runAfter";
import { notifyLiveScore } from "@/lib/notifications/liveScoreNotify";
import { afterResultChange } from "@/lib/competitions/afterResultChange";

type Params = {
  params: Promise<{ seasonCompetitionId: string; fixtureId: string }>;
};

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
    status: FixtureResultStatusSchema.optional(), // draft|submitted|approved|rejected
    setMatchStatusCompleted: z.boolean().optional(),
    correctionReason: z.string().max(2000).optional(),
    replayOfFixtureId: z.string().min(1).nullable().optional(),
    /** Goals in each extra-time period played after a level full time, in order. */
    extraTime: z.array(z.object({ home: z.number().int().min(0), away: z.number().int().min(0) })).max(30).optional(),
    /** Declare a level placing game a draw (time constraints etc.): both teams take the higher position. */
    declareDraw: z.object({ reason: z.string().max(300) }).optional(),
    /** A level final settled on a shootout: goals from the first round, then sudden-death pairs. */
    shootoutRounds: z.object({ first: z.object({ home: z.number().int().min(0), away: z.number().int().min(0) }), suddenDeath: z.array(z.object({ home: z.boolean(), away: z.boolean() })).max(50) }).optional(),
  })
  .strict();

export async function PATCH(request: NextRequest, { params }: Params) {
  // A scorer / umpire appointed to specific matches may only change those matches.
  const { fixtureId: scopedFixtureId } = await params;
  const areaDenied = await scopeGuard("fixtures", "PATCH", { fixtureId: scopedFixtureId });
  if (areaDenied) return areaDenied;

  const { user, response } = await requirePermission(request, "results.manage");
  if (response) return response;

  try {
    const { seasonCompetitionId, fixtureId } = await params;
    const body = BodySchema.parse(await request.json());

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

    const scope = await requireResourceAccess(
      request,
      "association",
      sc.owningAssociationId as string,
    );
    if (scope.response) return scope.response;

    // The association may have closed results for this season (an optional year-end lock).
    const locked = await seasonLockedResponse(db, [{ type: "association", id: String(sc.owningAssociationId ?? "") }], sc.season as string | undefined, "results");
    if (locked) return locked;

    const fixture = await db.collection("league_fixtures").findOne({
      seasonCompetitionId,
      fixtureId,
    });
    if (!fixture) {
      return NextResponse.json({ error: "Fixture not found" }, { status: 404 });
    }

    const requiresApproval = Boolean(sc.resultApprovalRequired);
    const nextStatus = body.status ?? "submitted";
    const perms = user.permissions as string[];
    const hasApprovePermission = perms.includes("results.approve");

    if (nextStatus === "approved" && requiresApproval) {
      if (!hasApprovePermission) {
        return NextResponse.json(
          { error: "Forbidden - Result approval required" },
          { status: 403 },
        );
      }
    }

    // A team under a decided suspension forfeits its matches in that period.
    const suspended = await suspendedSide(db, sc as Record<string, unknown>, fixture as Record<string, unknown>);
    if (suspended) {
      const lr = (sc.ladderRules as { forfeitWinnerGoals?: number } | undefined)?.forfeitWinnerGoals;
      const scores = forfeitScores(suspended.teamId, String(fixture.homeTeamId ?? ""), suspended.goalsConceded ?? lr);
      body.result = { ...body.result, ...(scores ?? {}), resultType: "forfeit", forfeitingTeamId: suspended.teamId, notes: `${body.result.notes ? `${body.result.notes} ` : ""}Forfeit: team suspended (${suspended.reason}).`.trim() };
    }

    let finalDecision: unknown;
    let shootoutDetail: Record<string, unknown> | undefined;
    if (isFinalsFixture(fixture as Record<string, unknown>) && (fixture.finals as { tiebreak?: string } | undefined)?.tiebreak !== "ladder" && (body.extraTime || body.declareDraw || body.shootoutRounds)) {
      const applied = applyFinalOutcome({ fixture: fixture as Record<string, unknown>, result: body.result as Record<string, unknown>, knockoutTieBreak: sc.knockoutTieBreak, takers: takersFor(sc.knockoutTieBreak, (sc as Record<string, unknown>).discipline as string | undefined), extraTime: body.extraTime, shootoutRounds: body.shootoutRounds, declareDraw: body.declareDraw ?? null });
      if (!applied.ok) return NextResponse.json({ error: applied.error, code: "bad_final_outcome" }, { status: 400 });
      body.result = applied.result as typeof body.result;
      finalDecision = applied.decision;
      shootoutDetail = applied.shootoutDetail;
    }
    const mergedResult = mergeResultPatch(
      fixture.result as Record<string, unknown> | null | undefined,
      body.result,
    );

    // Every final must have a winner: a level final is not final until a shootout (one for one after the first round) has one.
    if ((nextStatus === "submitted" || nextStatus === "approved") && isFinalsFixture(fixture as Record<string, unknown>)
      && (fixture.finals as { tiebreak?: string } | undefined)?.tiebreak !== "ladder" && drawnFinalNeedsWinner(mergedResult as Record<string, unknown>) && !isDeclaredDraw(finalDecision === undefined ? fixture.finalDecision : finalDecision)) {
      return NextResponse.json({ error: DRAWN_FINAL_MESSAGE, code: "drawn_final" }, { status: 409 });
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
      result: mergedResult,
      ...(finalDecision !== undefined ? { finalDecision } : {}),
      ...(shootoutDetail ? { shootoutDetail } : {}),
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
      if (body.setMatchStatusCompleted) $set.status = "completed";
    }

    if (nextStatus === "rejected") {
      $set.resultApprovedAt = null;
      $set.resultApprovedBy = null;
    }

    await db
      .collection("league_fixtures")
      .updateOne({ fixtureId, seasonCompetitionId }, { $set });

    // The match has just been finalised: tell followers who asked for live scores.
    if ($set.status === "completed" && fixture.status !== "completed") {
      runAfter(() => notifyLiveScore(db, { fixtureId, fullTime: true }));
    }

    const updated = await db.collection("league_fixtures").findOne({
      fixtureId,
      seasonCompetitionId,
    });

    // Ladders and player stats are worked out from fixtures: clear the cached ladder and check finals already played.
    const finalsCheck = await afterResultChange(db, sc as Record<string, unknown>);

    // A completed match pays the people who worked it (best effort: the result is already saved).
    if ($set.status === "completed" && updated) {
      try { await createPayLinesForFixture(db, updated as Record<string, unknown>, user.userId); }
      catch (e) { console.error("auto pay lines failed:", e); }
    }

    await logPlatformAudit({
      userId: user.userId,
      userEmail: user.email,
      category: "result",
      action: "patch",
      resourceType: "fixture",
      resourceId: fixtureId,
      summary: isCorrection
        ? `Result correction (${nextStatus})`
        : `Updated result (${nextStatus})`,
      before: {
        result: fixture.result ?? null,
        resultStatus: fixture.resultStatus ?? null,
      },
      after: {
        result: updated?.result ?? null,
        resultStatus: updated?.resultStatus ?? null,
      },
      metadata: {
        seasonCompetitionId,
        owningAssociationId: sc.owningAssociationId,
        requiresApproval,
        isCorrection,
        resultBodyChanged,
        statusChanged,
        correctionReason: body.correctionReason?.trim() || undefined,
        replayOfFixtureId: body.replayOfFixtureId ?? undefined,
        ...(finalsCheck.conflicts.length ? { finalsConflicts: finalsCheck.conflicts } : {}),
      },
    });

    return NextResponse.json({ ...updated, _id: updated?._id?.toString?.(), finalsCheck });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 },
      );
    }
    console.error("PATCH fixture result error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}

/** The suspended team (if any) among the two playing this fixture. */
async function suspendedSide(db: import("mongodb").Db, sc: Record<string, unknown>, fixture: Record<string, unknown>): Promise<TeamSuspension | null> {
  const list = sc.teamSuspensions as TeamSuspension[] | undefined;
  if (!list?.length) return null;
  const f = { fixtureId: String(fixture.fixtureId), scheduledStart: (fixture.scheduledStart as string | null | undefined) ?? null };
  for (const teamId of [String(fixture.homeTeamId ?? ""), String(fixture.awayTeamId ?? "")]) {
    if (!teamId || !list.some((s) => s.teamId === teamId)) continue;
    const mine = (await db.collection("league_fixtures").find({ seasonCompetitionId: String(sc.seasonCompetitionId), status: { $ne: "cancelled" }, $or: [{ homeTeamId: teamId }, { awayTeamId: teamId }] }, { projection: { fixtureId: 1, scheduledStart: 1 } }).limit(500).toArray()) as unknown as { fixtureId: string; scheduledStart?: string | null }[];
    const hit = suspensionCovering(list, teamId, f, mine);
    if (hit) return hit;
  }
  return null;
}
