// lib/clubFixtures.ts — a club's upcoming fixtures and recent results, shaped for the My club's fixtures page.

export interface FixtureDoc {
  fixtureId: string;
  seasonCompetitionId?: string;
  homeTeamId?: string;
  awayTeamId?: string;
  scheduledStart?: string | null;
  venueName?: string | null;
  round?: number | null;
  status?: string;
  resultStatus?: string;
  result?: { homeScore?: number | null; awayScore?: number | null } | null;
}

export interface ClubFixtureRow {
  fixtureId: string;
  teamId: string;
  team: string;
  opponent: string;
  home: boolean;
  startsAt: string;
  venue: string;
  round: number | null;
  /** Our score then theirs, once finished. */
  score: { us: number; them: number } | null;
  outcome: "Won" | "Lost" | "Drawn" | null;
}

/** One row per club team in the fixture (a club playing itself gives two rows). Null when no club team is in it. */
export function clubFixtureRows(f: FixtureDoc, clubTeams: Set<string>, names: Map<string, string>): ClubFixtureRow[] {
  if (!f.scheduledStart) return [];
  const home = String(f.homeTeamId ?? ""), away = String(f.awayTeamId ?? "");
  const h = f.result?.homeScore, a = f.result?.awayScore;
  const done = (f.status === "completed" || f.resultStatus === "approved") && typeof h === "number" && typeof a === "number";
  const out: ClubFixtureRow[] = [];
  for (const [mine, theirs, isHome] of [[home, away, true], [away, home, false]] as const) {
    if (!mine || !clubTeams.has(mine)) continue;
    const us = done ? (isHome ? (h as number) : (a as number)) : null;
    const them = done ? (isHome ? (a as number) : (h as number)) : null;
    out.push({
      fixtureId: f.fixtureId, teamId: mine, team: names.get(mine) || mine, opponent: names.get(theirs) || (theirs ? theirs : "TBC"), home: isHome,
      startsAt: f.scheduledStart, venue: String(f.venueName ?? ""), round: f.round ?? null,
      score: us !== null && them !== null ? { us, them } : null,
      outcome: us !== null && them !== null ? (us > them ? "Won" : us < them ? "Lost" : "Drawn") : null,
    });
  }
  return out;
}

export interface LadderRowIn { pos: number; teamId: string; teamName: string | null; p: number; w: number; d: number; l: number; gd: number; pts: number; level?: boolean }
export interface ClubLadderRow { pos: number; team: string; p: number; w: number; d: number; l: number; gd: number; pts: number; mine: boolean; level: boolean }

/** A ladder as the club page shows it: ranked, with the club's own teams marked. */
export function clubLadderRows(rows: LadderRowIn[], clubTeams: Set<string>): ClubLadderRow[] {
  return [...rows]
    .sort((a, b) => a.pos - b.pos)
    .slice(0, 40)
    .map((r) => ({ pos: r.pos, team: r.teamName || r.teamId, p: r.p, w: r.w, d: r.d, l: r.l, gd: r.gd, pts: r.pts, mine: clubTeams.has(r.teamId), level: !!r.level }));
}
