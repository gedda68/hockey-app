// PATCH / DELETE — single award row for a league season competition.

import { archiveDelete } from "@/lib/audit/archiveDelete";
import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import clientPromise from "@/lib/mongodb";
import {
  requireAnyPermission,
  requireResourceAccess,
} from "@/lib/auth/middleware";
import { PatchCompetitionAwardBodySchema } from "@/lib/db/schemas/competitionAwards.schema";
import {
  fetchMemberDisplayName,
  resolveTeamName,
  ensureCompetitionAwardIndexes,
  COMPETITION_AWARDS_COLLECTION,
  serializeAwardForClient,
  validateLeagueAwardMember,
} from "@/lib/competitions/competitionAwards";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import type { CompetitionAwardType } from "@/lib/db/schemas/competitionAwards.schema";

type Params = {
  params: Promise<{ seasonCompetitionId: string; awardRecordId: string }>;
};

export async function PATCH(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fixtures", "PATCH");
  if (areaDenied) return areaDenied;

  const { user, response } = await requireAnyPermission(request, [
    "competitions.manage",
    "results.manage",
  ]);
  if (response) return response;

  try {
    const { seasonCompetitionId, awardRecordId } = await params;
    const body = PatchCompetitionAwardBodySchema.parse(await request.json());

    const client = await clientPromise;
    const db = client.db(dbName());
    await ensureCompetitionAwardIndexes(db);

    const sc = await db.collection("season_competitions").findOne({ seasonCompetitionId });
    if (!sc) {
      return NextResponse.json({ error: "Season competition not found" }, { status: 404 });
    }

    const scope = await requireResourceAccess(
      request,
      "association",
      sc.owningAssociationId as string,
    );
    if (scope.response) return scope.response;

    const existing = await db.collection(COMPETITION_AWARDS_COLLECTION).findOne({
      awardRecordId,
      context: "league",
      seasonCompetitionId,
    });
    if (!existing) {
      return NextResponse.json({ error: "Award not found" }, { status: 404 });
    }

    const awardType = existing.awardType as CompetitionAwardType;
    const memberId = body.memberId ?? String(existing.memberId ?? "");
    const teamId =
      body.teamId !== undefined
        ? body.teamId === null
          ? null
          : String(body.teamId).trim()
        : (existing.teamId as string | null) ?? null;

    if (awardType === "player_of_match") {
      const fixtureId = String(existing.fixtureId ?? "");
      const fx = await db.collection("league_fixtures").findOne({ seasonCompetitionId, fixtureId });
      if (!fx) {
        return NextResponse.json({ error: "Fixture not found" }, { status: 404 });
      }
      const homeTeamId = String(fx.homeTeamId ?? "");
      const awayTeamId = String(fx.awayTeamId ?? "");
      const tid = teamId ?? "";
      if (!tid) {
        return NextResponse.json(
          { error: "teamId is required for player of the match" },
          { status: 400 },
        );
      }
      const v = await validateLeagueAwardMember(
        db,
        seasonCompetitionId,
        awardType,
        fixtureId,
        memberId,
        tid,
        homeTeamId,
        awayTeamId,
      );
      if (!v.ok) {
        return NextResponse.json({ error: v.error }, { status: v.status });
      }
    } else {
      const v = await validateLeagueAwardMember(
        db,
        seasonCompetitionId,
        awardType,
        null,
        memberId,
        teamId,
        "",
        "",
      );
      if (!v.ok) {
        return NextResponse.json({ error: v.error }, { status: v.status });
      }
    }

    const memberDisplayName =
      body.memberId !== undefined
        ? await fetchMemberDisplayName(db, memberId)
        : String(existing.memberDisplayName ?? memberId);
    const teamName =
      body.teamId !== undefined ? await resolveTeamName(db, teamId) : (existing.teamName as string | null);

    const update: Record<string, unknown> = {
      updatedAt: new Date(),
      updatedBy: user.userId,
    };
    if (body.memberId !== undefined) {
      update.memberId = memberId;
      update.memberDisplayName = memberDisplayName;
    }
    if (body.teamId !== undefined) {
      update.teamId = teamId;
      update.teamName = teamName;
    }
    if (body.notes !== undefined) update.notes = body.notes;
    if (body.awardLabelSnapshot !== undefined) {
      update.awardLabelSnapshot = body.awardLabelSnapshot.trim();
    }

    await db.collection(COMPETITION_AWARDS_COLLECTION).updateOne(
      { awardRecordId, context: "league", seasonCompetitionId },
      { $set: update },
    );

    const updated = await db.collection(COMPETITION_AWARDS_COLLECTION).findOne({
      awardRecordId,
    });

    await logPlatformAudit({
      userId: user.userId,
      userEmail: user.email,
      category: "competition_awards",
      action: "patch",
      resourceType: "season_competition_award",
      resourceId: awardRecordId,
      summary: "Updated competition award",
      metadata: { seasonCompetitionId },
    });

    return NextResponse.json(serializeAwardForClient(updated as never));
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 },
      );
    }
    console.error("PATCH admin season award error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fixtures", "DELETE");
  if (areaDenied) return areaDenied;

  const { user, response } = await requireAnyPermission(request, [
    "competitions.manage",
    "results.manage",
  ]);
  if (response) return response;

  try {
    const { seasonCompetitionId, awardRecordId } = await params;
    const client = await clientPromise;
    const db = client.db(dbName());

    const sc = await db.collection("season_competitions").findOne({ seasonCompetitionId });
    if (!sc) {
      return NextResponse.json({ error: "Season competition not found" }, { status: 404 });
    }

    const scope = await requireResourceAccess(
      request,
      "association",
      sc.owningAssociationId as string,
    );
    if (scope.response) return scope.response;

    const res = await archiveDelete(db.collection(COMPETITION_AWARDS_COLLECTION), {
      awardRecordId,
      context: "league",
      seasonCompetitionId,
    });
    if (res.deletedCount === 0) {
      return NextResponse.json({ error: "Award not found" }, { status: 404 });
    }

    await logPlatformAudit({
      userId: user.userId,
      userEmail: user.email,
      category: "competition_awards",
      action: "delete",
      resourceType: "season_competition_award",
      resourceId: awardRecordId,
      summary: "Deleted competition award",
      metadata: { seasonCompetitionId },
    });

    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    console.error("DELETE admin season award error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
