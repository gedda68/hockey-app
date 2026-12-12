// Following: a member follows teams, clubs, associations, competitions, tournaments, matches and people, and is told
// about live goals and results for what they follow. Pure helpers, no database.

import { z } from "zod";

export const FOLLOW_KINDS = ["team", "club", "association", "competition", "tournament", "match", "person"] as const;
export type FollowKind = (typeof FOLLOW_KINDS)[number];
export const MAX_FOLLOWS = 200;
export const FOLLOWS_COLLECTION = "member_follows";

export const KIND_LABELS: Record<FollowKind, { one: string; many: string }> = {
  match: { one: "Match", many: "Matches" },
  team: { one: "Team", many: "Teams" },
  club: { one: "Club", many: "Clubs" },
  competition: { one: "Competition", many: "Competitions" },
  tournament: { one: "Tournament", many: "Tournaments" },
  association: { one: "Association", many: "Associations" },
  person: { one: "Person", many: "People" },
};

export type FollowRow = {
  followId: string;
  memberId: string;
  kind: FollowKind;
  targetId: string;
  /** Name shown in the list, taken from the target when it was followed. */
  name: string;
  /** Tell me about goals (and full time). */
  goals: boolean;
  /** Tell me the result at full time. */
  results: boolean;
  createdAt: string;
};

export const FollowBody = z
  .object({
    kind: z.enum(FOLLOW_KINDS),
    targetId: z.string().trim().min(1).max(120),
    goals: z.boolean().optional(),
    results: z.boolean().optional(),
  })
  .strict();

/** One string per followable thing, used to match a follow to a notification: "team:T1", "match:F9"… */
export const followKey = (kind: FollowKind | string, targetId: string) => `${kind}:${targetId}`;

export type FixtureRefs = {
  fixtureId: string;
  homeTeamId?: string | null;
  awayTeamId?: string | null;
  homeClubId?: string | null;
  awayClubId?: string | null;
  seasonCompetitionId?: string | null;
  owningAssociationId?: string | null;
  tournamentId?: string | null;
};

/** Everything a person could be following that a goal in this match concerns (people are added by the caller). */
export function refsForFixture(f: FixtureRefs): string[] {
  const keys = [
    followKey("match", f.fixtureId),
    f.homeTeamId && followKey("team", f.homeTeamId),
    f.awayTeamId && followKey("team", f.awayTeamId),
    f.homeClubId && followKey("club", f.homeClubId),
    f.awayClubId && followKey("club", f.awayClubId),
    f.seasonCompetitionId && followKey("competition", f.seasonCompetitionId),
    f.owningAssociationId && followKey("association", f.owningAssociationId),
    f.tournamentId && followKey("tournament", f.tournamentId),
  ].filter((k): k is string => typeof k === "string" && k.length > 0);
  return [...new Set(keys)];
}

/** Does this follow want to hear about this kind of live news? Full time reaches those with goals or results on. */
export function wants(f: Pick<FollowRow, "goals" | "results">, what: "goal" | "fulltime"): boolean {
  return what === "goal" ? f.goals : f.goals || f.results;
}

/** Whether a person under 18 (or of unknown age) — they can never be followed. */
export function isUnder18(dateOfBirth: unknown, now: Date = new Date()): boolean {
  const t = Date.parse(String(dateOfBirth ?? ""));
  if (Number.isNaN(t)) return true; // unknown age: treat as a child
  const dob = new Date(t);
  const adult = new Date(Date.UTC(dob.getUTCFullYear() + 18, dob.getUTCMonth(), dob.getUTCDate()));
  return now.getTime() < adult.getTime();
}

/** Badge count per follow, from unread notifications that carry `refs`. */
export function badgeCounts(unread: { refs?: string[] }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const n of unread) for (const r of n.refs ?? []) out[r] = (out[r] ?? 0) + 1;
  return out;
}

/** A public page for a follow, when there is one. */
export function hrefFor(kind: FollowKind | string, id: string): string | null {
  const e = encodeURIComponent(id);
  switch (kind) {
    case "match": return `/competitions/matches/${e}`;
    case "competition": return `/competitions/leagues/${e}`;
    case "tournament": return `/tournaments/${e}`;
    case "person": return `/competitions/players/${e}`;
    case "club": return `/clubs/${e}`;
    default: return null;
  }
}
