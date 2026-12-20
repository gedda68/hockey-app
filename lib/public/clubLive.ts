// lib/public/clubLive.ts
// Live games for a club: fixtures in progress that involve one of its teams, with both club logos, the running
// score and a label like "BHL 1 Mens". A light query (no full-association match load) so it can be polled.

import type { Db } from "mongodb";
import { teamCategory, type TeamCategory } from "@/lib/clubs/clubPortalData";
import { isLiveNow } from "@/lib/public/liveClock";

export interface LiveSide { name: string; icon?: string }
export interface LiveMatch {
  id: string;
  /** e.g. "BHL 1 Mens", "U14 Girls" */
  label: string;
  start: string;
  home: LiveSide;
  away: LiveSide;
  homeScore: number;
  awayScore: number;
  ours: "home" | "away";
}

const GENDER_WORD: Record<TeamCategory, string> = {
  mens: "Mens", womens: "Womens", "masters-men": "Masters Men", "masters-women": "Masters Women", "junior-boys": "Boys", "junior-girls": "Girls",
};
const HAS_GENDER = /\b(men'?s|women'?s|boys?|girls?|masters|ladies|mixed|coed)\b/i;

export function liveLabel(division: string, category: TeamCategory): string {
  const d = division.replace(/\s+/g, " ").trim();
  return !d ? GENDER_WORD[category] : HAS_GENDER.test(d) ? d : `${d} ${GENDER_WORD[category]}`;
}

export async function loadClubLive(db: Db, club: { id: string; logo?: string }, now = new Date()): Promise<LiveMatch[]> {
  const teams = await db.collection("teams").find({ clubId: club.id }, { projection: { teamId: 1, name: 1, grade: 1, ageCategory: 1, gender: 1 } }).limit(2000).toArray();
  if (!teams.length) return [];
  const mine = new Map(teams.map((t) => [String(t.teamId), t]));
  const fixtures = await db.collection("league_fixtures").find(
    { published: true, status: "in_progress", $or: [{ homeTeamId: { $in: [...mine.keys()] } }, { awayTeamId: { $in: [...mine.keys()] } }] },
    { projection: { fixtureId: 1, scheduledStart: 1, seasonCompetitionId: 1, homeTeamId: 1, awayTeamId: 1, result: 1 } },
  ).limit(50).toArray();
  const live = fixtures.filter((f) => f.scheduledStart && isLiveNow(new Date(f.scheduledStart).toISOString(), now.getTime()));
  if (!live.length) return [];

  const otherIds = [...new Set(live.flatMap((f) => [String(f.homeTeamId), String(f.awayTeamId)]))].filter((id) => !mine.has(id));
  const others = otherIds.length ? await db.collection("teams").find({ teamId: { $in: otherIds } }, { projection: { teamId: 1, name: 1, displayName: 1, clubId: 1 } }).toArray() : [];
  const clubIds = [...new Set(others.map((t) => String(t.clubId ?? "")).filter(Boolean))];
  const clubs = clubIds.length ? await db.collection("clubs").find({ id: { $in: clubIds } }, { projection: { id: 1, logo: 1, iconSrc: 1, icon: 1 } }).toArray() : [];
  const logoOf = (c: Record<string, unknown> | undefined) => (c ? String(c.logo || c.iconSrc || c.icon || "") || undefined : undefined);
  const logoByClub = new Map(clubs.map((c) => [String(c.id), logoOf(c)]));
  const otherById = new Map(others.map((t) => [String(t.teamId), t]));
  const scs = await db.collection("season_competitions").find({ seasonCompetitionId: { $in: [...new Set(live.map((f) => String(f.seasonCompetitionId)))] } }, { projection: { seasonCompetitionId: 1, displayName: 1 } }).toArray();
  const scName = new Map(scs.map((s) => [String(s.seasonCompetitionId), String(s.displayName ?? "")]));

  return live.map((f): LiveMatch => {
    const homeId = String(f.homeTeamId), awayId = String(f.awayTeamId);
    const ours: "home" | "away" = mine.has(homeId) ? "home" : "away";
    const ourTeam = mine.get(ours === "home" ? homeId : awayId)!;
    const side = (id: string): LiveSide => {
      const t = mine.get(id);
      if (t) return { name: String(t.name ?? "Team"), icon: club.logo || undefined };
      const o = otherById.get(id);
      return { name: String(o?.displayName ?? o?.name ?? "Opponent"), icon: o?.clubId ? logoByClub.get(String(o.clubId)) : undefined };
    };
    const r = (f.result ?? {}) as { homeScore?: unknown; awayScore?: unknown };
    return {
      id: String(f.fixtureId),
      label: liveLabel(scName.get(String(f.seasonCompetitionId)) || String(ourTeam.grade ?? ""), teamCategory({ ageCategory: ourTeam.ageCategory, gender: ourTeam.gender, name: ourTeam.name, grade: ourTeam.grade })),
      start: new Date(f.scheduledStart).toISOString(),
      home: side(homeId), away: side(awayId),
      homeScore: typeof r.homeScore === "number" ? r.homeScore : 0,
      awayScore: typeof r.awayScore === "number" ? r.awayScore : 0,
      ours,
    };
  });
}
