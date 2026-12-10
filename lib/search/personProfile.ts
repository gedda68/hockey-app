// lib/search/personProfile.ts — the public information about one person found in a search: the teams they are listed on
// and the published matches they played in or coached/managed. Name, team, competition, date, opponent and score only.
// Nothing here is shown unless the person is already findable (see canSeeProfile), so a profile can't be opened by guessing an id.
import type { Db } from "mongodb";
import { memberDisplayName } from "@/lib/competitions/playerSeasonStats";
import { findPublicPlayerFootprints, PUBLIC_SC_STATUSES } from "@/lib/competitions/publicPlayerFootprint";
import { teamsListingPeople } from "@/lib/search/playerSearch";
import { optedInHits } from "@/lib/search/memberOptIn";
import { FIXTURE_LINEUPS_COLLECTION } from "@/lib/db/schemas/fixtureLineup.schema";

type Doc = Record<string, unknown>;

export interface ProfileGame { fixtureId: string; date: string | null; competition: string; season: string; round: number | null; team: string; opponent: string; role: string; score: string | null; venue: string | null }
export interface ProfileSeason { season: string; competition: string; team: string; played: number; coached: number; roles: string[] }
export interface PersonProfile { memberId: string; name: string; teams: string[]; seasons: ProfileSeason[]; games: ProfileGame[]; totals: { played: number; coached: number }; hasPlayerPage: boolean }

export const PROFILE_GAME_LIMIT = 40;

/** Pure: lineups + fixtures + names into the profile rows. Only published fixtures are ever passed in. */
export function shapeProfile(o: {
  limit?: number;
  memberId: string; name: string; teams: string[]; hasPlayerPage: boolean;
  lineups: Doc[]; fixtureById: Map<string, Doc>; teamName: (id: string) => string; compOf: (scId: string) => { competition: string; season: string };
}): PersonProfile {
  const limit = o.limit ?? PROFILE_GAME_LIMIT;
  const games: ProfileGame[] = [];
  for (const l of o.lineups) {
    const f = o.fixtureById.get(String(l.fixtureId)); if (!f) continue;
    const player = ((l.players as Doc[] | undefined) ?? []).find((p) => p.memberId === o.memberId && !p.didNotPlay);
    const staff = ((l.staff as Doc[] | undefined) ?? []).find((s) => s.memberId === o.memberId);
    if (!player && !staff) continue;
    const teamId = String(l.teamId); const home = String(f.homeTeamId) === teamId;
    const oppId = String(home ? f.awayTeamId : f.homeTeamId);
    const r = (f.result as Doc | null | undefined) ?? null;
    const hs = r?.homeScore, as = r?.awayScore;
    const score = typeof hs === "number" && typeof as === "number" ? (home ? `${hs}–${as}` : `${as}–${hs}`) : null;
    const c = o.compOf(String(f.seasonCompetitionId));
    games.push({ fixtureId: String(f.fixtureId), date: typeof f.scheduledStart === "string" ? f.scheduledStart : null, competition: c.competition, season: c.season, round: typeof f.round === "number" ? f.round : null, team: o.teamName(teamId), opponent: o.teamName(oppId), role: player ? "Player" : String(staff?.role ?? "Staff"), score, venue: typeof f.venueName === "string" ? f.venueName : null });
  }
  games.sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
  const by = new Map<string, ProfileSeason>();
  for (const g of games) {
    const k = `${g.season}|${g.competition}|${g.team}`;
    const s = by.get(k) ?? { season: g.season, competition: g.competition, team: g.team, played: 0, coached: 0, roles: [] };
    if (g.role === "Player") s.played++; else { s.coached++; if (!s.roles.includes(g.role)) s.roles.push(g.role); }
    by.set(k, s);
  }
  const seasons = [...by.values()].sort((a, b) => b.season.localeCompare(a.season) || a.competition.localeCompare(b.competition));
  return { memberId: o.memberId, name: o.name, teams: o.teams, seasons, games: games.slice(0, limit), totals: { played: games.filter((g) => g.role === "Player").length, coached: games.filter((g) => g.role !== "Player").length }, hasPlayerPage: o.hasPlayerPage };
}

/** DB: null when this person isn't publicly findable on this site. */
export async function loadPersonProfile(db: Db, memberId: string, allowedClubIds: string[] | null, gameLimit = PROFILE_GAME_LIMIT): Promise<PersonProfile | null> {
  const id = memberId.trim(); if (!id || id.length > 80) return null;
  const m = (await db.collection("members").findOne({ memberId: id }, { projection: { memberId: 1, "personalInfo.firstName": 1, "personalInfo.lastName": 1, "personalInfo.displayName": 1, "personalInfo.dateOfBirth": 1, "privacy.listedInClubSearch": 1, "membership.clubId": 1, clubId: 1 } })) as Doc | null;
  if (!m) return null;
  const name = memberDisplayName(m as never); if (!name) return null;

  const fp = (await findPublicPlayerFootprints(db, [id])).get(id);
  const inScopeClubs = allowedClubIds?.length ? allowedClubIds : null;
  const listed = inScopeClubs ? await teamsListingPeople(db, inScopeClubs, [id]) : [];
  const optedIn = inScopeClubs ? optedInHits([m], memberDisplayName as never).filter((o) => inScopeClubs.includes(o.clubId)).length > 0 : false;
  if (allowedClubIds && allowedClubIds.length === 0) return null;
  // With no club or association in scope (the main site), a coach or manager named on a published team sheet can be found too.
  const onSheet = !inScopeClubs && !fp ? !!(await db.collection(FIXTURE_LINEUPS_COLLECTION).findOne({ "staff.memberId": id }, { projection: { _id: 1 } })) : false;
  if (!fp && listed.length === 0 && !optedIn && !onSheet) return null;
  // On a club or association site the person must belong to that site (a team in scope, or an opt-in in scope).
  const teamDocsInScope = listed.map((t) => String(t.displayName ?? t.name ?? t.teamId ?? "")).filter(Boolean);

  const lineups = (await db.collection(FIXTURE_LINEUPS_COLLECTION).find({ $or: [{ "players.memberId": id }, { "staff.memberId": id }] }, { projection: { fixtureId: 1, teamId: 1, "players.memberId": 1, "players.didNotPlay": 1, "staff.memberId": 1, "staff.role": 1 } }).limit(1000).toArray()) as Doc[];
  const fixtures = lineups.length ? ((await db.collection("league_fixtures").find({ fixtureId: { $in: [...new Set(lineups.map((l) => String(l.fixtureId)))] }, published: true }, { projection: { fixtureId: 1, seasonCompetitionId: 1, homeTeamId: 1, awayTeamId: 1, scheduledStart: 1, round: 1, venueName: 1, result: 1 } }).limit(1000).toArray()) as Doc[]) : [];
  const scIds = [...new Set(fixtures.map((f) => String(f.seasonCompetitionId)))];
  const scs = scIds.length ? ((await db.collection("season_competitions").find({ seasonCompetitionId: { $in: scIds }, status: { $in: [...PUBLIC_SC_STATUSES] } }, { projection: { seasonCompetitionId: 1, season: 1, competitionId: 1, displayName: 1 } }).toArray()) as Doc[]) : [];
  const publicSc = new Set(scs.map((s) => String(s.seasonCompetitionId)));
  const comps = scs.length ? ((await db.collection("competitions").find({ competitionId: { $in: scs.map((s) => String(s.competitionId)) } }, { projection: { competitionId: 1, name: 1 } }).toArray()) as Doc[]) : [];
  const visibleFixtures = fixtures.filter((f) => publicSc.has(String(f.seasonCompetitionId)));
  // On a club site, only that club's teams' games are shown.
  const teamIds = [...new Set([...(fp?.teamIds ?? []), ...lineups.map((l) => String(l.teamId)), ...visibleFixtures.flatMap((f) => [String(f.homeTeamId), String(f.awayTeamId)])])];
  const teams = teamIds.length ? ((await db.collection("teams").find({ teamId: { $in: teamIds } }, { projection: { teamId: 1, clubId: 1, name: 1, displayName: 1 } }).toArray()) as Doc[]) : [];
  const tName = new Map(teams.map((t) => [String(t.teamId), String(t.displayName ?? t.name ?? t.teamId)]));
  const tClub = new Map(teams.map((t) => [String(t.teamId), String(t.clubId ?? "")]));
  // A person found only through results must still have a team in this club or association to be shown here.
  if (inScopeClubs && listed.length === 0 && !optedIn && !(fp?.teamIds ?? []).some((t) => inScopeClubs.includes(tClub.get(t) ?? ""))) return null;
  const scoped = inScopeClubs ? lineups.filter((l) => inScopeClubs.includes(tClub.get(String(l.teamId)) ?? "")) : lineups;
  const scById = new Map(scs.map((s) => [String(s.seasonCompetitionId), s]));

  return shapeProfile({
    limit: gameLimit,
    memberId: id, name, hasPlayerPage: !!fp,
    teams: [...new Set([...teamDocsInScope, ...(fp ? fp.teamIds.map((t) => tName.get(t) ?? "").filter(Boolean) : [])])].slice(0, 6),
    lineups: scoped, fixtureById: new Map(visibleFixtures.map((f) => [String(f.fixtureId), f])),
    teamName: (tid) => tName.get(tid) ?? "Team",
    compOf: (scId) => { const sc = scById.get(scId); return { competition: String(comps.find((c) => c.competitionId === sc?.competitionId)?.name ?? sc?.displayName ?? "Competition"), season: String(sc?.season ?? "") }; },
  });
}
