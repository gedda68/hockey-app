// lib/data/liveStandings.ts
// Server-only helpers for computed standings (E4).

import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { computeSeasonCompetitionStandings, loadLeagueFixturesForStandings } from "@/lib/competitions/standings";
import { buildSeasonLadderView } from "@/lib/competitions/ladderView";
import { listPublicLeagues } from "@/lib/public/publicLeagues";
import { finalsQualifiers } from "@/lib/draw/finals";
import { readSeasonFormat } from "@/lib/competitions/seasonFormat";
import { describePromotionRelegation, readPromotionRelegation, zonesFor } from "@/lib/competitions/promotionRelegation";
import { ladderFinalistCount } from "@/lib/competitions/seasonFinalsRules";
import type { Division, Team } from "@/types";

/** Link to every match a team played in the season competition. */
function teamMatchesHref(seasonCompetitionId: string, team: Team): string | null {
  if (!team.teamId) return null;
  return `/competitions/matches?${new URLSearchParams({ view: "results", seasonCompetitionId, teamId: team.teamId, round: "All", status: "All" }).toString()}`;
}

const PUBLIC_SC_STATUSES = new Set(["published", "in_progress", "completed"]);

type ColorMap = Map<string, { primaryColor: string; secondaryColor: string }>;

let colorCachePromise: Promise<ColorMap> | null = null;

async function getClubColorMap(): Promise<ColorMap> {
  if (!colorCachePromise) {
    colorCachePromise = (async () => {
      try {
        const client = await clientPromise;
        const db = client.db(dbName());
        const clubs = await db
          .collection("clubs")
          .find(
            {},
            {
              projection: {
                name: 1,
                shortName: 1,
                slug: 1,
                colors: 1,
              },
            },
          )
          .limit(3000).toArray();

        const map: ColorMap = new Map();
        for (const club of clubs) {
          const primary = club.colors?.primary || club.colors?.primaryColor || "#06054e";
          const secondary = club.colors?.secondary || club.colors?.secondaryColor || "#1a1870";
          const entry = { primaryColor: primary, secondaryColor: secondary };

          const names = [club.name, club.shortName, club.slug].filter(
            Boolean,
          ) as string[];
          for (const n of names) map.set(n.toLowerCase(), entry);
        }

        return map;
      } catch {
        return new Map();
      }
    })();
  }
  return colorCachePromise;
}

function findColors(
  name: string,
  colorMap: ColorMap,
): { primaryColor?: string; secondaryColor?: string } {
  const lower = name.toLowerCase();
  if (colorMap.has(lower)) return colorMap.get(lower)!;
  for (const [key, colors] of colorMap) {
    if (lower.startsWith(key) || key.startsWith(lower)) return colors;
    if (lower.includes(key) || key.includes(lower)) return colors;
  }
  return {};
}

export async function listPublicSeasonCompetitions(): Promise<
  Array<{
    seasonCompetitionId: string;
    season: string;
    competitionId: string;
    competitionName: string | null;
    owningAssociationId: string;
    status: string;
  }>
> {
  const rows = await listPublicLeagues();
  return rows
    .filter((s) => s.seasonCompetitionId && s.season && s.competitionId)
    .sort((a, b) => (b.season || "").localeCompare(a.season || ""));
}

export async function getLiveStandingsDivision(
  seasonCompetitionId: string,
): Promise<Division | null> {
  const client = await clientPromise;
  const db = client.db(dbName());

  const sc = await db.collection("season_competitions").findOne({
    seasonCompetitionId,
  });
  if (!sc) return null;

  const status = sc.status as string | undefined;
  if (!status || !PUBLIC_SC_STATUSES.has(status)) return null;

  const requiresApproval = Boolean(sc.resultApprovalRequired);
  const standings = await computeSeasonCompetitionStandings({
    db,
    seasonCompetitionId,
    ladderRules: sc.ladderRules ?? null,
    requiresResultApproval: requiresApproval,
    publishedOnly: true,
  });

  const colorMap = await getClubColorMap();

  // Club logo + colours via each team's own club (exact), falling back to name matching
  const teamDocs = await db
    .collection("teams")
    .find({ teamId: { $in: standings.map((r) => r.teamId) } }, { projection: { teamId: 1, clubId: 1, competitionDivisionId: 1 } })
    .toArray();
  const clubIdByTeam = new Map(teamDocs.map((t) => [String(t.teamId), String(t.clubId ?? "")]));
  const clubDocs = await db
    .collection("clubs")
    .find({ id: { $in: [...new Set([...clubIdByTeam.values()].filter(Boolean))] } }, { projection: { id: 1, logo: 1, iconSrc: 1, colors: 1 } })
    .toArray();
  const clubById = new Map(clubDocs.map((c) => [String(c.id), c]));

  const teams: Team[] = standings.map((r) => {
    const club = r.teamName ?? r.teamId;
    const clubId = clubIdByTeam.get(r.teamId) || undefined;
    const clubDoc = clubId ? clubById.get(clubId) : undefined;
    const logo = (clubDoc?.logo as string | undefined) || (clubDoc?.iconSrc as string | undefined) || undefined;
    const exactColors = clubDoc?.colors?.primary
      ? { primaryColor: String(clubDoc.colors.primary), secondaryColor: String(clubDoc.colors.secondary || clubDoc.colors.primary) }
      : null;
    return {
      pos: r.pos,
      club,
      teamId: r.teamId,
      clubId,
      icon: logo,
      pts: r.pts,
      p: r.p,
      w: r.w,
      d: r.d,
      l: r.l,
      goalsFor: r.gf,
      goalsAgainst: r.ga,
      gd: r.gd,
      ...(exactColors ?? findColors(club, colorMap)),
    };
  });

  // Resolve division label from competition name + season
  const comp = await db.collection("competitions").findOne(
    { competitionId: sc.competitionId },
    { projection: { name: 1 } },
  );

  const label = comp?.name ? String(comp.name) : "Ladder";
  const finalsPlaces = sc.seasonFormat?.finals ? finalsQualifiers(teams.length, readSeasonFormat(sc.seasonFormat).finals) : sc.finalsSeries ? ladderFinalistCount(teams.length, sc.finalsSeries) : undefined;
  const fixtures = await loadLeagueFixturesForStandings(db, seasonCompetitionId, true);
  const level = new Map(standings.filter((s) => s.level).map((s) => [s.teamId, true]));
  const pr = readPromotionRelegation(sc.promotionRelegation);
  const zones = zonesFor(pr, ((sc.divisions ?? []) as { divisionId?: string }[]).map((d) => String(d.divisionId)), standings.map((r) => r.teamId), Object.fromEntries(teamDocs.map((t) => [String(t.teamId), t.competitionDivisionId ? String(t.competitionDivisionId) : null])));
  const ladder = buildSeasonLadderView({
    teams: teams.map((t) => ({ ...t, level: level.has(t.teamId ?? ""), href: teamMatchesHref(seasonCompetitionId, t) })),
    fixtures, sc: sc as Record<string, unknown>, title: label, label, finalsPlaces, zones, zoneNote: describePromotionRelegation(pr),
  });
  return {
    divisionName: comp?.name
      ? `${comp.name} — Ladder`
      : `Season Competition ${seasonCompetitionId} — Ladder`,
    year: sc.season ?? undefined,
    slug: seasonCompetitionId,
    teams,
    finalsPlaces,
    ladder,
  };
}

