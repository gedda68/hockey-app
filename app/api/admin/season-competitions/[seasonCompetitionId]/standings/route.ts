// GET /api/admin/season-competitions/[seasonCompetitionId]/standings
// Admin standings preview (includes unpublished fixtures too by default) (E4, E5, E8).

import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import {
  requireAnyPermission,
  requireResourceAccess,
} from "@/lib/auth/middleware";
import { loadLeagueFixturesForStandings } from "@/lib/competitions/standings";
import { buildSeasonLadderView } from "@/lib/competitions/ladderView";
import { getSeasonCompetitionStandingsReadBundle } from "@/lib/competitions/standingsBundle";

type Params = { params: Promise<{ seasonCompetitionId: string }> };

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
    const includeUnpublished =
      (request.nextUrl.searchParams.get("includeUnpublished") ?? "1") === "1";
    const includeRollups =
      (request.nextUrl.searchParams.get("includeRollups") ?? "") === "1";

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

    const requiresApproval = Boolean(sc.resultApprovalRequired);
    const owningAssociationId = String(sc.owningAssociationId ?? "");

    const { standings, rollups } = await getSeasonCompetitionStandingsReadBundle({
      seasonCompetitionId,
      owningAssociationId,
      ladderRules: sc.ladderRules ?? null,
      requiresResultApproval: requiresApproval,
      publishedOnly: !includeUnpublished,
      includeRollups,
    });

    const fixtures = await loadLeagueFixturesForStandings(db, seasonCompetitionId, !includeUnpublished);
    const comp = await db.collection("competitions").findOne({ competitionId: sc.competitionId }, { projection: { name: 1 } });
    const ladder = buildSeasonLadderView({
      teams: standings.map((r) => ({ teamId: r.teamId, club: r.teamName ?? r.teamId, pos: r.pos, p: r.p, w: r.w, d: r.d, l: r.l, goalsFor: r.gf, goalsAgainst: r.ga, gd: r.gd, pts: r.pts, level: r.level })),
      fixtures, sc: sc as Record<string, unknown>, title: String(comp?.name ?? "Ladder"), label: String(comp?.name ?? "Ladder"),
    });
    return NextResponse.json({
      ladder,
      seasonCompetitionId,
      season: sc.season ?? null,
      requiresResultApproval: requiresApproval,
      ladderRules: sc.ladderRules ?? null,
      standings,
      ...(includeRollups && rollups ? { rollups } : {}),
    });
  } catch (error: unknown) {
    console.error("GET admin standings error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
