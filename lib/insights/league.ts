// lib/insights/league.ts
// Club league table for an association: members, teams, money and compliance side by side, with the gaps flagged
// so support goes where it is needed before the season starts. Pure: per-club facts in, ranked rows out.

export const MIN_SQUAD_DEFAULT = 11;

export interface ClubFacts {
  clubId: string; name: string;
  members: number; membersPrevious: number; players: number;
  teams: number; teamsUnderMinimum: number; smallestSquad: number | null;
  coaches: number; coachesAccredited: number; umpires: number; firstAiders: number;
  billedCents: number; collectedCents: number; overdueCents: number;
}

export type Flag = "shrinking" | "short-squads" | "no-coach" | "coach-not-accredited" | "no-umpire" | "no-first-aid" | "fees-overdue" | "no-teams";
export const FLAG_TEXT: Record<Flag, string> = {
  shrinking: "Membership down 10% or more", "short-squads": "Team below minimum squad", "no-coach": "No registered coach",
  "coach-not-accredited": "No coach with a verified accreditation", "no-umpire": "No registered umpire", "no-first-aid": "No current first-aider",
  "fees-overdue": "Over 20% of fees overdue", "no-teams": "No teams entered",
};
const WEIGHT: Record<Flag, number> = { shrinking: 10, "short-squads": 15, "no-coach": 20, "coach-not-accredited": 10, "no-umpire": 5, "no-first-aid": 10, "fees-overdue": 15, "no-teams": 15 };

export interface ClubRow extends ClubFacts {
  changePct: number | null; collectedPct: number | null; overduePct: number | null;
  flags: Flag[]; score: number; rank: number; tier: "healthy" | "watch" | "needs-support";
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

export function clubFlags(c: ClubFacts): Flag[] {
  const f: Flag[] = [];
  if (c.membersPrevious >= 10 && c.members <= c.membersPrevious * 0.9) f.push("shrinking");
  if (c.teams === 0) f.push("no-teams");
  if (c.teamsUnderMinimum > 0) f.push("short-squads");
  if (c.teams > 0 && c.coaches === 0) f.push("no-coach");
  else if (c.teams > 0 && c.coachesAccredited === 0) f.push("coach-not-accredited");
  if (c.teams > 0 && c.umpires === 0) f.push("no-umpire");
  if (c.teams > 0 && c.firstAiders === 0) f.push("no-first-aid");
  if (c.billedCents > 0 && c.overdueCents / c.billedCents > 0.2) f.push("fees-overdue");
  return f;
}

/** Best club first. Score starts at 100 and loses points for each gap; ties go to the larger club. */
export function clubLeague(clubs: ClubFacts[]): ClubRow[] {
  const rows = clubs.map((c): ClubRow => {
    const flags = clubFlags(c);
    const score = Math.max(0, 100 - flags.reduce((s, f) => s + WEIGHT[f], 0));
    return { ...c, changePct: c.membersPrevious > 0 ? Math.round(((c.members - c.membersPrevious) / c.membersPrevious) * 1000) / 10 : null, collectedPct: pct(c.collectedCents, c.billedCents), overduePct: pct(c.overdueCents, c.billedCents), flags, score, rank: 0, tier: score >= 80 ? "healthy" : score >= 50 ? "watch" : "needs-support" };
  }).sort((a, b) => b.score - a.score || b.members - a.members || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].score === r.score ? rows[i - 1].rank : i + 1; });
  return rows;
}

export function leagueSummary(rows: ClubRow[]) {
  const by = (f: Flag) => rows.filter((r) => r.flags.includes(f)).length;
  return { clubs: rows.length, members: rows.reduce((s, r) => s + r.members, 0), needsSupport: rows.filter((r) => r.tier === "needs-support").length, watch: rows.filter((r) => r.tier === "watch").length, healthy: rows.filter((r) => r.tier === "healthy").length, shrinking: by("shrinking"), shortSquads: by("short-squads"), noCoach: by("no-coach"), noUmpire: by("no-umpire"), noFirstAid: by("no-first-aid"), overdue: by("fees-overdue") };
}
