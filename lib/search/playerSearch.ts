// lib/search/playerSearch.ts
// Public player search. Privacy rules, all enforced here:
//  - only members with a counted stat in a published fixture of a public season
//    competition can be found (see publicPlayerFootprint.ts);
//  - only the display name, team names and a season count leave this module — no
//    date of birth, contact, medical or membership details;
//  - on a club / association portal, only players who played for an in-scope club.

import type { Db } from "mongodb";
import { memberDisplayName } from "@/lib/competitions/playerSeasonStats";
import {
  findPublicPlayerFootprints,
  type PlayerFootprint,
} from "@/lib/competitions/publicPlayerFootprint";
import { optedInHits } from "@/lib/search/memberOptIn";
import { buildPlayerNameFilter } from "@/lib/search/playerNameFilter";
import { FIXTURE_LINEUPS_COLLECTION } from "@/lib/db/schemas/fixtureLineup.schema";

/** Name matches considered before the (more expensive) visibility check. */
export const PLAYER_CANDIDATE_LIMIT = 40;
export const PLAYER_RESULT_LIMIT = 10;
/** Name matches among a club or association's own members, looked at before the general list. */
export const SCOPED_CANDIDATE_LIMIT = 200;

export type PlayerSearchHit = {
  memberId: string;
  displayName: string;
  /** Up to two team names, most relevant first. */
  teamNames: string[];
  seasonCount: number;
  /** Listed on a public team page but with no counted stat yet: there is no player page, so link to the club's teams. */
  rosterOnly?: true;
  clubId?: string;
};

export type TeamLite = {
  teamId: string;
  clubId: string;
  label: string;
};

/** Pure: turn candidates + footprints into ordered, tenant-scoped hits. */
export function shapePlayerHits(args: {
  candidates: Array<{ memberId: string; displayName: string }>;
  footprints: Map<string, PlayerFootprint>;
  teamsById: Map<string, TeamLite>;
  /** null = no tenant restriction (apex site). */
  allowedClubIds: string[] | null;
  limit?: number;
}): PlayerSearchHit[] {
  const { candidates, footprints, teamsById, allowedClubIds } = args;
  const limit = args.limit ?? PLAYER_RESULT_LIMIT;
  const allowed = allowedClubIds ? new Set(allowedClubIds) : null;

  const hits: PlayerSearchHit[] = [];
  for (const c of candidates) {
    const fp = footprints.get(c.memberId);
    if (!fp || !c.displayName) continue;

    const teams = fp.teamIds
      .map((id) => teamsById.get(id))
      .filter((t): t is TeamLite => Boolean(t))
      .filter((t) => !allowed || allowed.has(t.clubId));

    // On a scoped portal a player with no in-scope team is simply not visible there.
    if (allowed && teams.length === 0) continue;

    hits.push({
      memberId: c.memberId,
      displayName: c.displayName,
      teamNames: [...new Set(teams.map((t) => t.label))].slice(0, 2),
      seasonCount: fp.seasonCompetitions.length,
    });
  }

  hits.sort(
    (a, b) =>
      a.displayName.localeCompare(b.displayName) ||
      a.memberId.localeCompare(b.memberId),
  );
  return hits.slice(0, limit);
}

/**
 * The club's non-archived teams that list any of these people on their public team page: on the team's roster, or named
 * (as a player who played, or as staff) in one of its team sheets. Returned in the shape `rosterOnlyHits` reads.
 */
export async function teamsListingPeople(db: Db, clubIds: string[], memberIds: string[]): Promise<Array<Record<string, unknown>>> {
  const base = { clubId: { $in: clubIds }, status: { $ne: "archived" } };
  const proj = { teamId: 1, clubId: 1, name: 1, displayName: 1 };
  const [byRoster, allTeams] = await Promise.all([
    db.collection("teams").find({ ...base, "roster.memberId": { $in: memberIds } }).project({ ...proj, roster: 1 }).limit(500).toArray(),
    db.collection("teams").find(base).project(proj).limit(3000).toArray(),
  ]);
  const byId = new Map<string, Record<string, unknown>>();
  for (const t of allTeams) byId.set(String(t.teamId), { ...t, roster: [] });
  for (const t of byRoster) byId.set(String(t.teamId), { ...(byId.get(String(t.teamId)) ?? {}), ...t });
  const sheets = byId.size
    ? await db.collection(FIXTURE_LINEUPS_COLLECTION).find({ teamId: { $in: [...byId.keys()] }, $or: [{ "players.memberId": { $in: memberIds } }, { "staff.memberId": { $in: memberIds } }] }).project({ teamId: 1, "players.memberId": 1, "players.didNotPlay": 1, "staff.memberId": 1 }).limit(2000).toArray()
    : [];
  for (const l of sheets) {
    const t = byId.get(String(l.teamId)); if (!t) continue;
    const named = [...((l.players as Array<Record<string, unknown>> | undefined) ?? []).filter((p) => !p.didNotPlay), ...((l.staff as Array<Record<string, unknown>> | undefined) ?? [])];
    t.roster = [...((t.roster as unknown[]) ?? []), ...named.map((p) => ({ memberId: p.memberId }))];
  }
  return [...byId.values()].filter((t) => ((t.roster as Array<Record<string, unknown>>) ?? []).some((r) => memberIds.includes(String(r?.memberId ?? ""))));
}

/** Pure: people named on a club's public team pages, who have no counted stat yet. */
export function rosterOnlyHits(
  candidates: Array<{ memberId: string; displayName: string }>,
  teams: Array<Record<string, unknown>>,
): PlayerSearchHit[] {
  const out: PlayerSearchHit[] = [];
  for (const c of candidates) {
    const mine = teams.filter((t) => ((t.roster as Array<Record<string, unknown>> | undefined) ?? []).some((r) => String(r?.memberId ?? "") === c.memberId));
    if (!mine.length) continue;
    out.push({
      memberId: c.memberId,
      displayName: c.displayName,
      teamNames: [...new Set(mine.map((t) => String(t.displayName ?? t.name ?? t.teamId ?? "").trim()).filter(Boolean))].slice(0, 2),
      seasonCount: 0,
      rosterOnly: true,
      clubId: String(mine[0].clubId ?? ""),
    });
  }
  return out;
}

export async function searchPublicPlayers(
  db: Db,
  q: string,
  opts: { allowedClubIds: string[] | null; limit?: number },
): Promise<PlayerSearchHit[]> {
  const filter = buildPlayerNameFilter(q);
  if (!filter) return [];

  // Data minimisation: only names leave this module.
  const projection = { memberId: 1, "personalInfo.firstName": 1, "personalInfo.lastName": 1, "personalInfo.displayName": 1 };
  // Within a club only: also what is needed to honour an adult's choice to be listed (the birth date is read just to confirm they are 18+, and never returned).
  const scopedProjection = { ...projection, "personalInfo.dateOfBirth": 1, "privacy.listedInClubSearch": 1, "membership.clubId": 1, clubId: 1 };
  // On a club or association site, look first among that site's own members, so a common name elsewhere
  // can't fill the candidate list before the right person is reached.
  const scoped = opts.allowedClubIds?.length
    ? await db.collection("members").find({ $and: [filter, { $or: [{ "membership.clubId": { $in: opts.allowedClubIds } }, { clubId: { $in: opts.allowedClubIds } }] }] }).project(scopedProjection).limit(SCOPED_CANDIDATE_LIMIT).toArray()
    : [];
  const general = await db.collection("members").find(filter).project(projection).limit(PLAYER_CANDIDATE_LIMIT).toArray();
  const seen = new Set<string>();
  const members = [...scoped, ...general].filter((m) => { const id = String(m.memberId ?? ""); if (!id || seen.has(id)) return false; seen.add(id); return true; });

  const candidates = members
    .map((m) => ({
      memberId: String(m.memberId ?? "").trim(),
      displayName: memberDisplayName(m),
    }))
    .filter((c) => c.memberId && c.displayName);
  if (candidates.length === 0) return [];

  // Adults who chose to be found by name on their own club's site. Only on a club or association site, never everywhere.
  const optedIn = optedInHits(scoped, memberDisplayName);

  const footprints = await findPublicPlayerFootprints(
    db,
    candidates.map((c) => c.memberId),
  );

  // On a club or association site, anyone named on one of that club's public team pages can be found too,
  // because the team page already shows their name and team to everyone.
  const rosterTeams = opts.allowedClubIds?.length ? await teamsListingPeople(db, opts.allowedClubIds, candidates.map((c) => c.memberId)) : [];
  if (footprints.size === 0 && rosterTeams.length === 0 && optedIn.length === 0) return [];

  const teamIds = [...new Set([...footprints.values()].flatMap((f) => f.teamIds))];
  const teamDocs =
    teamIds.length > 0
      ? await db
          .collection("teams")
          .find({ teamId: { $in: teamIds } })
          .project({ teamId: 1, clubId: 1, name: 1, displayName: 1 })
          .toArray()
      : [];

  const teamsById = new Map<string, TeamLite>();
  for (const t of teamDocs) {
    const teamId = String(t.teamId ?? "").trim();
    if (!teamId) continue;
    teamsById.set(teamId, {
      teamId,
      clubId: String(t.clubId ?? "").trim(),
      label: String(t.displayName ?? t.name ?? teamId).trim(),
    });
  }

  const limit = opts.limit ?? PLAYER_RESULT_LIMIT;
  const withProfile = shapePlayerHits({ candidates, footprints, teamsById, allowedClubIds: opts.allowedClubIds, limit: Infinity });
  const have = new Set(withProfile.map((h) => h.memberId));
  const rosterHits = rosterOnlyHits(candidates.filter((c) => !have.has(c.memberId)), rosterTeams);
  const shown = new Set([...have, ...rosterHits.map((h) => h.memberId)]);
  const listed: PlayerSearchHit[] = optedIn.filter((o) => !shown.has(o.memberId)).map((o) => ({ memberId: o.memberId, displayName: o.displayName, teamNames: [], seasonCount: 0, rosterOnly: true, clubId: o.clubId }));
  return [...withProfile, ...rosterHits, ...listed]
    .sort((a, b) => a.displayName.localeCompare(b.displayName) || a.memberId.localeCompare(b.memberId))
    .slice(0, limit);
}
