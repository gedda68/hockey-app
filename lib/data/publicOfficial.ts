// lib/data/publicOfficial.ts — the public page for an umpire or technical official: their name, the competitions they have
// officiated in and the published matches, each linking to the match centre. Name, role, match and score only. Nothing
// is shown for someone who has no published appointment (so the page can't be used to look people up).
import type { Db } from "mongodb";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { PUBLIC_SC_STATUSES } from "@/lib/competitions/publicPlayerFootprint";
import { memberPhotoIfConsented, memberPublicName } from "@/lib/data/matchPlayers";
import { officialGroup, officialRoleLabel, type OfficialGroup } from "@/lib/data/matchOfficials";

type Doc = Record<string, unknown>;

export interface OfficialMatch { fixtureId: string; dateTime: string | null; competitionName: string; round: number | null; home: string; away: string; homeScore: number | null; awayScore: number | null; role: string; group: OfficialGroup; season: string }
export interface OfficialSeasonRow { season: string; competitionName: string; seasonCompetitionId: string; matches: number; roles: string[] }
export interface PublicOfficialProfile { memberId: string; name: string; photoUrl: string | null; totals: { matches: number; competitions: number }; seasons: OfficialSeasonRow[]; recentMatches: OfficialMatch[]; /** Every match, for the person page. */ allMatches: OfficialMatch[] }

export const OFFICIAL_MATCH_LIMIT = 50;

/** Pure: appointments on published fixtures into the profile rows. */
export function shapeOfficialProfile(o: {
  memberId: string; name: string; photoUrl: string | null; fixtures: Doc[];
  teamName: (id: string) => string; comp: (scId: string) => { competitionName: string; season: string };
}): PublicOfficialProfile {
  const matches: OfficialMatch[] = [];
  for (const f of o.fixtures) {
    const slots = ((f.umpires as Doc[] | undefined) ?? []).filter((s) => s.umpireId === o.memberId && s.allocationStatus !== "declined" && s.attendance !== "no_show");
    if (!slots.length) continue;
    const r = (f.result as Doc | null | undefined) ?? null;
    const c = o.comp(String(f.seasonCompetitionId));
    for (const slot of slots) {
      matches.push({
        fixtureId: String(f.fixtureId), dateTime: typeof f.scheduledStart === "string" ? f.scheduledStart : null, competitionName: c.competitionName, season: c.season,
        round: typeof f.round === "number" ? f.round : null, home: o.teamName(String(f.homeTeamId)), away: o.teamName(String(f.awayTeamId)),
        homeScore: typeof r?.homeScore === "number" ? r.homeScore : null, awayScore: typeof r?.awayScore === "number" ? r.awayScore : null,
        role: officialRoleLabel(slot as never), group: officialGroup(slot as never),
      });
    }
  }
  matches.sort((a, b) => String(b.dateTime ?? "").localeCompare(String(a.dateTime ?? "")));
  const by = new Map<string, OfficialSeasonRow>();
  for (const f of o.fixtures) {
    const slots = ((f.umpires as Doc[] | undefined) ?? []).filter((s) => s.umpireId === o.memberId && s.allocationStatus !== "declined" && s.attendance !== "no_show");
    if (!slots.length) continue;
    const scId = String(f.seasonCompetitionId); const c = o.comp(scId);
    const row = by.get(scId) ?? { season: c.season, competitionName: c.competitionName, seasonCompetitionId: scId, matches: 0, roles: [] };
    row.matches++; for (const s of slots) { const l = officialRoleLabel(s as never); if (!row.roles.includes(l)) row.roles.push(l); }
    by.set(scId, row);
  }
  const seasons = [...by.values()].sort((a, b) => b.season.localeCompare(a.season) || a.competitionName.localeCompare(b.competitionName));
  return { memberId: o.memberId, name: o.name, photoUrl: o.photoUrl, totals: { matches: matches.length, competitions: seasons.length }, seasons, recentMatches: matches.slice(0, OFFICIAL_MATCH_LIMIT), allMatches: matches };
}

export async function getPublicOfficialProfile(memberId: string): Promise<PublicOfficialProfile | null> {
  const db = (await clientPromise).db(dbName());
  return loadOfficialProfile(db, memberId);
}

export async function loadOfficialProfile(db: Db, memberId: string): Promise<PublicOfficialProfile | null> {
  const id = memberId.trim(); if (!id || id.length > 80) return null;
  const member = (await db.collection("members").findOne({ memberId: id }, { projection: { memberId: 1, personalInfo: 1, consents: 1, "preferences.photoConsent": 1, "privacy.protected": 1 } })) as Doc | null;
  if (!member) return null;
  const fixtures = (await db.collection("league_fixtures").find({ published: true, umpires: { $elemMatch: { umpireId: id, allocationStatus: { $ne: "declined" } } } }, { projection: { fixtureId: 1, seasonCompetitionId: 1, round: 1, homeTeamId: 1, awayTeamId: 1, scheduledStart: 1, result: 1, umpires: 1 } }).limit(1500).toArray()) as Doc[];
  if (!fixtures.length) return null;
  const scIds = [...new Set(fixtures.map((f) => String(f.seasonCompetitionId)))];
  const scs = (await db.collection("season_competitions").find({ seasonCompetitionId: { $in: scIds }, status: { $in: [...PUBLIC_SC_STATUSES] } }, { projection: { seasonCompetitionId: 1, season: 1, competitionId: 1, displayName: 1 } }).toArray()) as Doc[];
  const publicSc = new Set(scs.map((s) => String(s.seasonCompetitionId)));
  const shown = fixtures.filter((f) => publicSc.has(String(f.seasonCompetitionId)));
  if (!shown.length) return null;
  const comps = (await db.collection("competitions").find({ competitionId: { $in: scs.map((s) => String(s.competitionId)) } }, { projection: { competitionId: 1, name: 1 } }).toArray()) as Doc[];
  const teamIds = [...new Set(shown.flatMap((f) => [String(f.homeTeamId), String(f.awayTeamId)]))];
  const teams = (await db.collection("teams").find({ teamId: { $in: teamIds } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).toArray()) as Doc[];
  const tName = new Map(teams.map((t) => [String(t.teamId), String(t.displayName ?? t.name ?? t.teamId)]));
  const scById = new Map(scs.map((s) => [String(s.seasonCompetitionId), s]));
  const profile = shapeOfficialProfile({
    memberId: id, name: memberPublicName(member, "Official"), photoUrl: memberPhotoIfConsented(member), fixtures: shown,
    teamName: (tid) => tName.get(tid) ?? "Team",
    comp: (scId) => { const sc = scById.get(scId); return { competitionName: String(comps.find((c) => c.competitionId === sc?.competitionId)?.name ?? sc?.displayName ?? "Competition"), season: String(sc?.season ?? "") }; },
  });
  return profile.totals.matches ? profile : null;
}
