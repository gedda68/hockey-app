// lib/coaching/history.ts
// A coach's record, written from data already held: team rosters (who was named coach) and match line-ups with
// approved results (which games they coached and how they went). Nobody keys it in.
// Pure: documents in, rows and totals out.

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface CoachingRow {
  year: string;
  team: string;
  roles: string[];
  /** Games coached with a result on record. */
  games: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  /** Named on a roster for the season (as opposed to only seen on match line-ups). */
  onRoster: boolean;
}

export interface CoachingTotals {
  games: number; wins: number; draws: number; losses: number;
  winPct: number | null;
  seasons: number;
  teams: number;
}

export interface CoachingHistory { rows: CoachingRow[]; totals: CoachingTotals }

const COACH_ROLE = /coach/i;
const SKIP_STATUS = new Set(["cancelled", "canceled", "postponed", "abandoned"]);
const norm = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const yearOf = (v: unknown) => { const m = String(v ?? "").match(/(19|20)\d{2}/); return m ? m[0] : String(v ?? "").trim(); };
const pretty = (v: string) => v.replace(/^role-/, "").replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export interface CoachingInput {
  memberId: string;
  rosters?: Doc[];
  lineups?: Doc[];
  fixtures?: Doc[];
  teamNames?: Map<string, string>;
}

/** The result counts only once it is final: approved, or a completed game with no review state recorded. */
export function finalResult(f: Doc): { home: number; away: number; forfeitedBy?: string } | null {
  if (SKIP_STATUS.has(String(f.status ?? "").toLowerCase())) return null;
  const r = f.result as Doc | null | undefined;
  if (!r || r.resultType === "abandoned") return null;
  const reviewed = f.resultStatus as string | null | undefined;
  const final = reviewed ? reviewed === "approved" : String(f.status ?? "").toLowerCase() === "completed";
  if (!final) return null;
  if (r.resultType === "forfeit" && r.forfeitingTeamId) return { home: 0, away: 0, forfeitedBy: String(r.forfeitingTeamId) };
  if (typeof r.homeScore !== "number" || typeof r.awayScore !== "number") return null;
  return { home: r.homeScore, away: r.awayScore };
}

export function buildCoachingHistory(input: CoachingInput): CoachingHistory {
  const { memberId, rosters = [], lineups = [], fixtures = [], teamNames = new Map() } = input;
  const rows: CoachingRow[] = [];

  const rowFor = (year: string, team: string): CoachingRow | null => {
    if (!year || !team) return null;
    const key = norm(team);
    const hit = rows.find((r) => r.year === year && (norm(r.team) === key || (key.length > 3 && (norm(r.team).includes(key) || key.includes(norm(r.team))))));
    if (hit) return hit;
    const fresh: CoachingRow = { year, team, roles: [], games: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, onRoster: false };
    rows.push(fresh);
    return fresh;
  };
  const addRole = (r: CoachingRow, role: string) => { if (!r.roles.includes(role)) r.roles.push(role); };

  // 1. Rosters: named head coach, assistant coach or other coaching staff
  for (const ro of rosters) {
    const year = yearOf(ro.season);
    for (const t of (ro.teams as Doc[] | undefined) ?? []) {
      const roles: string[] = [];
      if (t.coach?.memberId === memberId) roles.push("Coach");
      if (t.assistantCoach?.memberId === memberId) roles.push("Assistant Coach");
      for (const s of (t.staff as Doc[] | undefined) ?? []) if (s.memberId === memberId && COACH_ROLE.test(String(s.role ?? s.staffRoleCode ?? ""))) roles.push(pretty(String(s.role ?? s.staffRoleCode)));
      if (!roles.length) continue;
      const row = rowFor(year, String(t.name ?? ro.division ?? "Team"));
      if (!row) continue;
      row.onRoster = true;
      for (const r of roles) addRole(row, r);
    }
  }

  // 2. Match line-ups: each game this person is listed as coaching, with its final result
  const byId = new Map(fixtures.map((f) => [String(f.fixtureId), f]));
  const counted = new Set<string>();
  for (const lu of lineups) {
    const staff = ((lu.staff as Doc[] | undefined) ?? []).find((s) => s.memberId === memberId && COACH_ROLE.test(String(s.role ?? "")));
    if (!staff) continue;
    const f = byId.get(String(lu.fixtureId));
    if (!f) continue;
    const res = finalResult(f);
    if (!res || !f.scheduledStart) continue;
    const key = `${lu.fixtureId}|${lu.teamId}`;
    if (counted.has(key)) continue;
    counted.add(key);
    const team = teamNames.get(String(lu.teamId)) ?? String(lu.teamId ?? "");
    const row = rowFor(String(new Date(f.scheduledStart).getFullYear()), team);
    if (!row) continue;
    addRole(row, pretty(String(staff.role)));
    const home = String(lu.teamId) === String(f.homeTeamId);
    if (!home && String(lu.teamId) !== String(f.awayTeamId)) continue;
    row.games += 1;
    if (res.forfeitedBy) { if (res.forfeitedBy === String(lu.teamId)) row.losses += 1; else row.wins += 1; continue; }
    const mine = home ? res.home : res.away, theirs = home ? res.away : res.home;
    row.goalsFor += mine; row.goalsAgainst += theirs;
    if (mine > theirs) row.wins += 1; else if (mine < theirs) row.losses += 1; else row.draws += 1;
  }

  rows.sort((a, b) => b.year.localeCompare(a.year) || a.team.localeCompare(b.team));
  const t = rows.reduce((a, r) => ({ games: a.games + r.games, wins: a.wins + r.wins, draws: a.draws + r.draws, losses: a.losses + r.losses }), { games: 0, wins: 0, draws: 0, losses: 0 });
  return {
    rows,
    totals: {
      ...t,
      winPct: t.games ? Math.round((t.wins / t.games) * 1000) / 10 : null,
      seasons: new Set(rows.map((r) => r.year)).size,
      teams: new Set(rows.map((r) => norm(r.team))).size,
    },
  };
}
