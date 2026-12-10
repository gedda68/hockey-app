// lib/insights/mostgames.ts
// The members who played the most games in a calendar year, and the year's totals beside the year before. A game is a
// completed, normally played fixture in which the member was named in the line-up and did not sit out. A member who
// played for two teams in the same round is counted once per fixture, never twice for the same game.
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const r1 = (n: number) => Math.round(n * 10) / 10;
export const TOP_N = 25;

export interface Counted { byMember: Map<string, { fixtures: Set<string>; teams: Set<string>; clubs: Set<string> }>; matches: number }

export function countGames(o: { fixtures: Doc[]; lineups: Doc[]; teams: Map<string, { name: string; club: string }> }): Counted {
  const done = o.fixtures.filter((f) => String(f.status) === "completed" && (f.result?.resultType ?? "normal") === "normal");
  const ids = new Set(done.map((f) => String(f.fixtureId)));
  const byMember: Counted["byMember"] = new Map();
  for (const l of o.lineups) {
    const fid = String(l.fixtureId); if (!ids.has(fid)) continue;
    const info = o.teams.get(String(l.teamId)); if (!info) continue;
    for (const p of (l.players ?? []) as Doc[]) {
      if (!p?.memberId || p.didNotPlay) continue;
      const k = String(p.memberId);
      const e = byMember.get(k) ?? (byMember.set(k, { fixtures: new Set(), teams: new Set(), clubs: new Set() }), byMember.get(k)!);
      e.fixtures.add(fid); e.teams.add(info.name); e.clubs.add(info.club);
    }
  }
  return { byMember, matches: done.length };
}

const ranked = (c: Counted) => [...c.byMember].map(([id, e]) => ({ id, games: e.fixtures.size })).sort((a, b) => b.games - a.games || a.id.localeCompare(b.id));
export const topMemberIds = (c: Counted, n = TOP_N): string[] => ranked(c).slice(0, n).map((x) => x.id);

export interface MostGamesRow { rank: number; memberId: string; name: string; games: number; teams: string[]; clubs: string[]; share: number | null }
export interface YearTotals { year: string; matches: number; players: number; appearances: number; avgPerPlayer: number | null; mostGames: number }
export interface MostGamesReport { year: string; top: MostGamesRow[]; totals: YearTotals; previous: YearTotals | null; change: { players: number | null; appearances: number | null; matches: number | null }; notes: string[] }

function totals(year: string, c: Counted): YearTotals {
  const r = ranked(c); const appearances = r.reduce((s, x) => s + x.games, 0);
  return { year, matches: c.matches, players: r.length, appearances, avgPerPlayer: r.length ? r1(appearances / r.length) : null, mostGames: r[0]?.games ?? 0 };
}
const pct = (now: number, was: number) => (was ? Math.round(((now - was) / was) * 1000) / 10 : null);

export function mostGamesReport(o: { year: string; current: Counted; previous: Counted | null; memberName: (id: string) => string }): MostGamesReport {
  const r = ranked(o.current);
  const top: MostGamesRow[] = [];
  let rank = 0, last = -1;
  for (const [i, x] of r.slice(0, TOP_N).entries()) {
    if (x.games !== last) { rank = i + 1; last = x.games; }
    const e = o.current.byMember.get(x.id)!;
    top.push({ rank, memberId: x.id, name: o.memberName(x.id), games: x.games, teams: [...e.teams].sort(), clubs: [...e.clubs].sort(), share: o.current.matches ? Math.round((x.games / o.current.matches) * 100) : null });
  }
  const cur = totals(o.year, o.current), prev = o.previous ? totals(String(Number(o.year) - 1), o.previous) : null;
  const notes = [
    "A game counts when the member was named in the match-day line-up and did not sit out. Only completed games played normally are included (forfeits and abandoned games are not).",
    "Someone who played for two teams in the same round is counted once for each game they played.",
    "Share is the games played as a percentage of all completed games in the year in this club or association.",
  ];
  if (r.length > TOP_N && r[TOP_N]?.games === r[TOP_N - 1]?.games) notes.push(`More than one member is level on ${r[TOP_N - 1].games} games at the bottom of the list; only the first ${TOP_N} are shown.`);
  if (!cur.matches) notes.unshift("No completed games with line-ups for this year.");
  return { year: o.year, top, totals: cur, previous: prev, change: { players: prev ? pct(cur.players, prev.players) : null, appearances: prev ? pct(cur.appearances, prev.appearances) : null, matches: prev ? pct(cur.matches, prev.matches) : null }, notes };
}
