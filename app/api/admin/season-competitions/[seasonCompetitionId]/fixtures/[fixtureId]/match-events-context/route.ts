// GET .../fixtures/[fixtureId]/match-events-context
// Roster options + labels for the match-events admin UI (E6).

import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import {
  requirePermission,
  requireResourceAccess,
} from "@/lib/auth/middleware";
import { buildRosterOptionsForTeams } from "@/lib/competitions/matchEventRoster";
import { memberDisplayName } from "@/lib/competitions/playerSeasonStats";
import { keeperOnField, playedOptions, type LineupPlayerRow } from "@/lib/competitions/matchLineup";
import { FIXTURE_LINEUPS_COLLECTION } from "@/lib/db/schemas/fixtureLineup.schema";

type Params = {
  params: Promise<{ seasonCompetitionId: string; fixtureId: string }>;
};

import { takersFor } from "@/lib/competitions/finalsDecision";
import { teamLabel } from "@/lib/draw/finalsFill";
export async function GET(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fixtures", "GET");
  if (areaDenied) return areaDenied;

  const { response } = await requirePermission(request, "results.manage");
  if (response) return response;

  try {
    const { seasonCompetitionId, fixtureId } = await params;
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

    const homeTeamId = String(fixture.homeTeamId ?? "");
    const awayTeamId = String(fixture.awayTeamId ?? "");

    const teams =
      homeTeamId && awayTeamId
        ? await db
            .collection("teams")
            .find({ teamId: { $in: [homeTeamId, awayTeamId] } })
            .project({ teamId: 1, name: 1, displayName: 1 })
            .toArray()
        : [];

    const nameByTeam = new Map<string, string>();
    for (const t of teams) {
      const id = String(t.teamId ?? "");
      const label =
        (typeof t.displayName === "string" && t.displayName) ||
        (typeof t.name === "string" && t.name) ||
        id;
      if (id) nameByTeam.set(id, label);
    }

    const { home, away } = await buildRosterOptionsForTeams(
      db,
      homeTeamId,
      awayTeamId,
    );

    // Who actually played, when the match line-up has been recorded (otherwise null and the whole roster is used).
    const lineups = await db.collection(FIXTURE_LINEUPS_COLLECTION).find({ fixtureId }, { projection: { teamId: 1, players: 1 } }).toArray();
    const playersByTeam = new Map(lineups.map((l) => [String(l.teamId), (l.players ?? []) as LineupPlayerRow[]]));
    const names = new Map([...home, ...away].map((r) => [r.memberId, { displayName: r.displayName, jerseyNumber: r.jerseyNumber ?? null }]));
    const unnamed = [...new Set([...playersByTeam.values()].flat().map((p) => String(p.memberId)))].filter((id) => !names.has(id));
    if (unnamed.length) {
      const ms = await db.collection("members").find({ memberId: { $in: unnamed } }).project({ memberId: 1, personalInfo: 1 }).toArray();
      for (const m of ms) names.set(String(m.memberId), { displayName: memberDisplayName(m) || String(m.memberId), jerseyNumber: null });
    }

    return NextResponse.json({
      seasonCompetitionId,
      fixtureId,
      round: fixture.round ?? null,
      homePlayed: playedOptions(playersByTeam.get(homeTeamId), names),
      awayPlayed: playedOptions(playersByTeam.get(awayTeamId), names),
      homeTeamId,
      awayTeamId,
      homeTeamName: teamLabel(homeTeamId, (x) => nameByTeam.get(x)),
      awayTeamName: teamLabel(awayTeamId, (x) => nameByTeam.get(x)),
      homeRoster: home,
      awayRoster: away,
      matchEvents: fixture.matchEvents ?? [],
      bonusGoal: sc.bonusGoal === true,
      resultStatus: fixture.resultStatus ?? null,
      homeKeeperOnField: keeperOnField(playersByTeam.get(homeTeamId), fixture.keeperOnField?.[homeTeamId]),
      awayKeeperOnField: keeperOnField(playersByTeam.get(awayTeamId), fixture.keeperOnField?.[awayTeamId]),
      finals: fixture.matchLevel === "finals" ? { tiebreak: fixture.finals?.tiebreak ?? "shootout", discipline: fixture.finals?.discipline ?? "field", shooters: takersFor(sc.knockoutTieBreak, fixture.finals?.discipline) } : null,
    });
  } catch (error: unknown) {
    console.error("GET match-events-context error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
