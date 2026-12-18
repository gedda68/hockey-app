/**
 * GET /api/admin/club-fixtures[?clubId=]
 * A club's upcoming fixtures (next 60 days), results (last 30 days) and the published ladders of the competitions its
 * teams are in, for all its teams, read-only.
 * Club staff see their own club; anyone else needs access to the club they ask for.
 */
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { userCanAccessClubResource } from "@/lib/auth/resourceAccessDb";
import { clubFixtureRows, clubLadderRows, type ClubFixtureRow, type FixtureDoc } from "@/lib/clubFixtures";
import { getSeasonCompetitionStandingsReadBundle } from "@/lib/competitions/standingsBundle";

const DAY = 86400000;

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const asked = new URL(request.url).searchParams.get("clubId")?.trim();
    const clubId = asked || session.clubId || "";
    if (!clubId) return NextResponse.json({ error: "Choose a club first" }, { status: 400 });
    if (asked && asked !== session.clubId && !(await userCanAccessClubResource(session, asked))) return NextResponse.json({ error: "You can't use that club" }, { status: 403 });

    const db = await getDatabase();
    const teams = await db.collection("teams").find({ clubId, status: { $ne: "archived" } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).limit(300).toArray();
    const mine = new Set(teams.map((t) => String(t.teamId)));
    if (!mine.size) return NextResponse.json({ upcoming: [], results: [] });

    const now = Date.now();
    const ids = [...mine];
    const fixtures = (await db.collection("league_fixtures").find(
      { $or: [{ homeTeamId: { $in: ids } }, { awayTeamId: { $in: ids } }], scheduledStart: { $gte: new Date(now - 30 * DAY).toISOString(), $lte: new Date(now + 60 * DAY).toISOString() } },
      { projection: { fixtureId: 1, seasonCompetitionId: 1, homeTeamId: 1, awayTeamId: 1, scheduledStart: 1, venueName: 1, round: 1, status: 1, resultStatus: 1, result: 1 } },
    ).limit(600).toArray()) as unknown as FixtureDoc[];

    const all = new Set<string>(ids);
    for (const f of fixtures) { if (f.homeTeamId) all.add(String(f.homeTeamId)); if (f.awayTeamId) all.add(String(f.awayTeamId)); }
    const named = all.size > mine.size ? await db.collection("teams").find({ teamId: { $in: [...all] } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).toArray() : teams;
    const names = new Map(named.map((t) => [String(t.teamId), String(t.displayName || t.name || "")]));

    const rows: ClubFixtureRow[] = fixtures.flatMap((f) => clubFixtureRows(f, mine, names));
    const upcoming = rows.filter((r) => !r.score && Date.parse(r.startsAt) >= now - 3 * 3600_000).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, 80);
    const results = rows.filter((r) => r.score).sort((a, b) => b.startsAt.localeCompare(a.startsAt)).slice(0, 80);

    // Published ladders for each competition a club team plays in (at most six), with the club's teams marked.
    const compIds = [...new Set(fixtures.filter((f) => f.seasonCompetitionId && (mine.has(String(f.homeTeamId)) || mine.has(String(f.awayTeamId)))).map((f) => String(f.seasonCompetitionId)))].slice(0, 6);
    const ladders: { seasonCompetitionId: string; name: string; rows: ReturnType<typeof clubLadderRows> }[] = [];
    for (const id of compIds) {
      try {
        const sc = await db.collection("season_competitions").findOne({ seasonCompetitionId: id });
        if (!sc) continue;
        const comp = sc.competitionId ? await db.collection("competitions").findOne({ competitionId: sc.competitionId }, { projection: { name: 1 } }) : null;
        const { standings } = await getSeasonCompetitionStandingsReadBundle({
          seasonCompetitionId: id, owningAssociationId: String(sc.owningAssociationId ?? ""), ladderRules: sc.ladderRules ?? null,
          requiresResultApproval: Boolean(sc.resultApprovalRequired), publishedOnly: true, includeRollups: false,
        });
        if (standings.length) ladders.push({ seasonCompetitionId: id, name: String(sc.name || comp?.name || id), rows: clubLadderRows(standings, mine) });
      } catch (e) { console.error("club-fixtures ladder error:", id, e); }
    }
    return NextResponse.json({ upcoming, results, ladders });
  } catch (e) {
    console.error("club-fixtures error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}
