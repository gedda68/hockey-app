// GET /api/admin/scorer/fixtures?from=<ISO>&to=<ISO>
// The matches a scorer can open on their phone: fixtures that start between two moments (the app sends the
// start and end of the person's own day), limited to the associations and appointed matches the person may score.

import { dbName } from "@/lib/dbName";
import { scopeGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { scoreFromEvents } from "@/lib/scoring/scorerRules";
import { teamLabel } from "@/lib/draw/finalsFill";

const MAX_SPAN_MS = 3 * 24 * 3600 * 1000;

export async function GET(request: NextRequest) {
  const { response } = await requirePermission(request, "results.manage");
  if (response) return response;

  const url = new URL(request.url);
  const from = new Date(url.searchParams.get("from") ?? "");
  const to = new Date(url.searchParams.get("to") ?? "");
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from) {
    return NextResponse.json({ error: "from and to must be dates, with to after from" }, { status: 400 });
  }
  if (to.getTime() - from.getTime() > MAX_SPAN_MS) {
    return NextResponse.json({ error: "Ask for no more than three days at a time" }, { status: 400 });
  }

  try {
    const db = (await clientPromise).db(dbName());
    const fixtures = await db
      .collection("league_fixtures")
      .find({ scheduledStart: { $gte: from.toISOString(), $lte: to.toISOString() }, status: { $ne: "cancelled" } })
      .sort({ scheduledStart: 1 })
      .limit(300)
      .toArray();
    if (!fixtures.length) return NextResponse.json({ fixtures: [] });

    const scIds = [...new Set(fixtures.map((f) => String(f.seasonCompetitionId)))];
    const comps = await db
      .collection("season_competitions")
      .find({ seasonCompetitionId: { $in: scIds } }, { projection: { seasonCompetitionId: 1, owningAssociationId: 1, displayName: 1, competitionName: 1, name: 1 } })
      .toArray();

    // Keep only competitions whose association this person may work in.
    const allowed = new Map<string, string>();
    const assocOk = new Map<string, boolean>();
    for (const c of comps) {
      const assoc = String(c.owningAssociationId ?? "");
      if (!assocOk.has(assoc)) assocOk.set(assoc, !(await requireResourceAccess(request, "association", assoc)).response);
      if (assocOk.get(assoc)) allowed.set(String(c.seasonCompetitionId), String(c.displayName ?? c.competitionName ?? c.name ?? c.seasonCompetitionId));
    }

    const mine = fixtures.filter((f) => allowed.has(String(f.seasonCompetitionId)));
    const teamIds = [...new Set(mine.flatMap((f) => [String(f.homeTeamId ?? ""), String(f.awayTeamId ?? "")]).filter(Boolean))];
    const teams = teamIds.length
      ? await db.collection("teams").find({ teamId: { $in: teamIds } }).project({ teamId: 1, name: 1, displayName: 1 }).toArray()
      : [];
    const nameByTeam = new Map(teams.map((t) => [String(t.teamId), String(t.displayName || t.name || t.teamId)]));

    const out = [];
    for (const f of mine) {
      // A scorer appointed to particular matches sees only those.
      if (await scopeGuard("fixtures", "PATCH", { fixtureId: String(f.fixtureId) })) continue;
      const home = String(f.homeTeamId ?? "");
      const away = String(f.awayTeamId ?? "");
      const events = Array.isArray(f.matchEvents) ? f.matchEvents : [];
      out.push({
        seasonCompetitionId: String(f.seasonCompetitionId),
        fixtureId: String(f.fixtureId),
        competitionName: allowed.get(String(f.seasonCompetitionId)),
        round: f.round ?? null,
        scheduledStart: f.scheduledStart ?? null,
        venueName: f.venueName ?? null,
        status: String(f.status ?? "scheduled"),
        resultApproved: f.resultStatus === "approved",
        homeTeamName: teamLabel(home, (x) => nameByTeam.get(x)),
        awayTeamName: teamLabel(away, (x) => nameByTeam.get(x)),
        score: scoreFromEvents(events, home, away),
        eventCount: events.length,
      });
    }
    return NextResponse.json({ fixtures: out });
  } catch (e) {
    console.error("GET scorer fixtures error:", e);
    return NextResponse.json({ error: "Could not load matches" }, { status: 500 });
  }
}
