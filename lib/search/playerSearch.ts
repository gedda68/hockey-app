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
import { buildPlayerNameFilter } from "@/lib/search/playerNameFilter";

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

  // Data minimisation: names only.
  const projection = { memberId: 1, "personalInfo.firstName": 1, "personalInfo.lastName": 1, "personalInfo.displayName": 1 };
  // On a club or association site, look first among that site's own members, so a common name elsewhere
  // can't fill the candidate list before the right person is reached.
  const scoped = opts.allowedClubIds?.length
    ? await db.collection("members").find({ $and: [filter, { $or: [{ "membership.clubId": { $in: opts.allowedClubIds } }, { clubId: { $in: opts.allowedClubIds } }] }] }).project(projection).limit(SCOPED_CANDIDATE_LIMIT).toArray()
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

  const footprints = await findPublicPlayerFootprints(
    db,
    candidates.map((c) => c.memberId),
  );

  // On a club or association site, anyone named on one of that club's public team pages can be found too,
  // because the team page already shows their name and team to everyone.
  const rosterTeams = opts.allowedClubIds?.length
    ? ((await db.collection("teams").find({ clubId: { $in: opts.allowedClubIds }, status: { $ne: "archived" }, "roster.memberId": { $in: candidates.map((c) => c.memberId) } }).project({ teamId: 1, clubId: 1, name: 1, displayName: 1, roster: 1 }).limit(500).toArray()) as Array<Record<string, unknown>>)
    : [];
  if (footprints.size === 0 && rosterTeams.length === 0) return [];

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
  return [...withProfile, ...rosterHits]
    .sort((a, b) => a.displayName.localeCompare(b.displayName) || a.memberId.localeCompare(b.memberId))
    .slice(0, limit);
}
