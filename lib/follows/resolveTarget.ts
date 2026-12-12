// Finds what a follow points at, and says no to anything that must not be followed (a child, a protected person,
// something that doesn't exist). Returns the name to show and a public page to open.

import type { Db } from "mongodb";
import type { FollowKind } from "@/lib/follows/follows";
import { isUnder18 } from "@/lib/follows/follows";
import { isProtected } from "@/lib/members/protection";
import { memberPublicName } from "@/lib/data/matchPlayers";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Target = { name: string; href: string | null };

export async function resolveFollowTarget(db: Db, kind: FollowKind, id: string): Promise<Target | null> {
  switch (kind) {
    case "team": {
      const t = (await db.collection("teams").findOne({ teamId: id }, { projection: { name: 1, clubId: 1 } })) as Doc | null;
      return t ? { name: String(t.name ?? "Team"), href: null } : null;
    }
    case "club": {
      const c = (await db.collection("clubs").findOne({ id }, { projection: { name: 1, slug: 1 } })) as Doc | null;
      return c ? { name: String(c.name ?? "Club"), href: `/clubs/${encodeURIComponent(String(c.slug || id))}` } : null;
    }
    case "association": {
      const a = (await db.collection("associations").findOne({ associationId: id }, { projection: { name: 1 } })) as Doc | null;
      return a ? { name: String(a.name ?? "Association"), href: null } : null;
    }
    case "competition": {
      const sc = (await db.collection("season_competitions").findOne({ seasonCompetitionId: id }, { projection: { competitionId: 1, season: 1, status: 1 } })) as Doc | null;
      if (!sc || !["published", "in_progress", "completed"].includes(String(sc.status))) return null;
      const c = (await db.collection("competitions").findOne({ competitionId: sc.competitionId }, { projection: { name: 1 } })) as Doc | null;
      return { name: `${c?.name ?? "Competition"}${sc.season ? ` ${sc.season}` : ""}`, href: `/competitions/leagues/${encodeURIComponent(id)}` };
    }
    case "tournament": {
      const t = (await db.collection("rep_tournaments").findOne({ tournamentId: id }, { projection: { title: 1 } })) as Doc | null;
      return t ? { name: String(t.title ?? "Tournament"), href: `/tournaments/${encodeURIComponent(id)}` } : null;
    }
    case "match": {
      const f = (await db.collection("league_fixtures").findOne({ fixtureId: id, published: true }, { projection: { homeTeamId: 1, awayTeamId: 1 } })) as Doc | null;
      if (!f) return null;
      const teams = await db.collection("teams").find({ teamId: { $in: [f.homeTeamId, f.awayTeamId] } }, { projection: { teamId: 1, name: 1 } }).toArray();
      const nm = (tid: unknown) => String(teams.find((t) => t.teamId === tid)?.name ?? "TBC");
      return { name: `${nm(f.homeTeamId)} v ${nm(f.awayTeamId)}`, href: `/competitions/matches/${encodeURIComponent(id)}` };
    }
    case "person": {
      const m = (await db.collection("members").findOne({ memberId: id }, { projection: { personalInfo: 1, "privacy.protected": 1 } })) as Doc | null;
      // Never a protected person, never a child, never someone whose age isn't known.
      if (!m || isProtected(m) || isUnder18(m.personalInfo?.dateOfBirth)) return null;
      return { name: memberPublicName(m, "Player"), href: `/competitions/players/${encodeURIComponent(id)}` };
    }
  }
}
