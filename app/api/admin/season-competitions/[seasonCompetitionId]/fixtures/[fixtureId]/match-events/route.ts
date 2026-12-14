import { takersFor } from "@/lib/competitions/finalsDecision";
import { evaluateShootout } from "@/lib/competitions/shootoutRules";
// PATCH .../fixtures/[fixtureId]/match-events
// Replace fixture.matchEvents (player-level events, E6).

import { dbName } from "@/lib/dbName";
import { scopeGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { v4 as uuidv4 } from "uuid";
import clientPromise from "@/lib/mongodb";
import {
  requirePermission,
  requireResourceAccess,
} from "@/lib/auth/middleware";
import { bonusListError } from "@/lib/competitions/bonusGoal";
import { PatchMatchEventsBodySchema } from "@/lib/db/schemas/leagueFixture.schema";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import {
  loadRosterMemberIdsByTeamId,
  validateMatchEventsAgainstRosters,
} from "@/lib/competitions/matchEventRoster";

type Params = {
  params: Promise<{ seasonCompetitionId: string; fixtureId: string }>;
};

export async function PATCH(request: NextRequest, { params }: Params) {
  // A scorer / umpire appointed to specific matches may only change those matches.
  const { fixtureId: scopedFixtureId } = await params;
  const areaDenied = await scopeGuard("fixtures", "PATCH", { fixtureId: scopedFixtureId });
  if (areaDenied) return areaDenied;

  const { user, response } = await requirePermission(request, "results.manage");
  if (response) return response;

  try {
    const { seasonCompetitionId, fixtureId } = await params;
    const body = PatchMatchEventsBodySchema.parse(await request.json());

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

    const fixture = await db.collection("league_fixtures").findOne({
      seasonCompetitionId,
      fixtureId,
    });
    if (!fixture) {
      return NextResponse.json({ error: "Fixture not found" }, { status: 404 });
    }

    const home = String(fixture.homeTeamId ?? "");
    const away = String(fixture.awayTeamId ?? "");

    const normalized = body.events.map((e) => ({
      ...e,
      eventId: e.eventId?.trim() || uuidv4(),
    }));

    for (const e of normalized) {
      if (e.teamId !== home && e.teamId !== away) {
        return NextResponse.json(
          { error: `Event teamId must be home or away team (${home} / ${away})` },
          { status: 400 },
        );
      }
      if (e.kind === "goal" && e.assistMemberId && e.assistMemberId === e.memberId) {
        return NextResponse.json(
          { error: "assistMemberId cannot match scorer memberId" },
          { status: 400 },
        );
      }
    }

    // The optional bonus goal rule: set when the league is set up, or switched on later.
    const bonusError = bonusListError(sc.bonusGoal === true, normalized as never[]);
    if (bonusError) return NextResponse.json({ error: bonusError }, { status: 400 });

    // Finals: a shootout only applies when the game's draw rule is a shootout, and it must follow the shootout rules.
    const fin = fixture.matchLevel === "finals" ? (fixture.finals as { tiebreak?: string; discipline?: string } | undefined) : undefined;
    if (fin) {
      const shots = normalized.filter((e) => e.kind === "shootout_goal" || e.kind === "shootout_miss").map((e) => ({ teamId: e.teamId, shooterId: String(e.memberId ?? ""), scored: e.kind === "shootout_goal" }));
      if (shots.length && fin.tiebreak === "ladder") {
        return NextResponse.json({ error: "This final is settled by ladder position, so no shootout is played" }, { status: 400 });
      }
      if (shots.length) {
        const st = evaluateShootout(shots, home, away, takersFor(sc.knockoutTieBreak, fin.discipline));
        if (st.issues.length) return NextResponse.json({ error: st.issues[0] }, { status: 400 });
      }
    }

    if (!body.skipRosterValidation) {
      const rosterByTeam = await loadRosterMemberIdsByTeamId(db, [home, away]);
      const rosterCheck = validateMatchEventsAgainstRosters(
        normalized,
        home,
        away,
        rosterByTeam,
      );
      if (!rosterCheck.ok) {
        return NextResponse.json(
          { error: rosterCheck.error },
          { status: rosterCheck.status },
        );
      }
    }

    const nowIso = new Date().toISOString();
    await db.collection("league_fixtures").updateOne(
      { fixtureId, seasonCompetitionId },
      {
        $set: {
          matchEvents: normalized,
          updatedAt: nowIso,
          updatedBy: user.userId,
        },
      },
    );

    const updated = await db.collection("league_fixtures").findOne({
      fixtureId,
      seasonCompetitionId,
    });

    await logPlatformAudit({
      userId: user.userId,
      userEmail: user.email,
      category: "fixture",
      action: "match_events_replace",
      resourceType: "fixture",
      resourceId: fixtureId,
      summary: `Set matchEvents (${normalized.length} events)`,
      before: { matchEvents: fixture.matchEvents ?? null },
      after: { matchEvents: updated?.matchEvents ?? null },
      metadata: {
        seasonCompetitionId,
        owningAssociationId: sc.owningAssociationId,
        skipRosterValidation: Boolean(body.skipRosterValidation),
      },
    });

    return NextResponse.json({
      ...updated,
      _id: updated?._id?.toString?.(),
    });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 },
      );
    }
    console.error("PATCH match-events error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
