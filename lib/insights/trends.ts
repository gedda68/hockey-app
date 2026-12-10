// lib/insights/trends.ts
// How each competition has moved round by round: goals a game, margins, draws, and where every team has sat on the ladder.
// Positions use points then goal difference then goals for. Pure functions.
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const r1 = (n: number) => Math.round(n * 10) / 10;

export interface RoundPoint { round: number; games: number; goalsPerGame: number; avgMargin: number; drawPct: number }
export interface TeamTrend { teamId: string; name: string; positions: (number | null)[]; change: number | null; best: number | null; worst: number | null }
export interface CompetitionTrend { id: string; name: string; rounds: RoundPoint[]; roundNumbers: number[]; teams: TeamTrend[] }
export interface TrendsReport { season: string; competitions: CompetitionTrend[]; notes: string[] }

export function trendsReport(o: { season: string; fixtures: Doc[]; names: Map<string, string>; teamName: (id: string) => string; rules: Map<string, Doc> }): TrendsReport {
  const byComp = new Map<string, Doc[]>();
  for (const f of o.fixtures) {
    if (String(f.status) !== "completed" || !f.result || (f.result.resultType ?? "normal") !== "normal") continue;
    if (/^finals?$/i.test(String(f.matchLevel ?? ""))) continue;
    if (typeof f.round !== "number" || !f.homeTeamId || !f.awayTeamId) continue;
    const id = String(f.seasonCompetitionId ?? ""); if (!id) continue;
    (byComp.get(id) ?? byComp.set(id, []).get(id)!).push(f);
  }
  const competitions: CompetitionTrend[] = [];
  for (const [id, fx] of byComp) {
    const rules = o.rules.get(id) ?? {};
    const win = Number(rules.pointsWin ?? 3), draw = Number(rules.pointsDraw ?? 1), loss = Number(rules.pointsLoss ?? 0);
    const roundNumbers = [...new Set(fx.map((f) => f.round as number))].sort((a, b) => a - b);
    const tbl = new Map<string, { pts: number; gf: number; ga: number }>();
    const rounds: RoundPoint[] = [];
    const posByTeam = new Map<string, (number | null)[]>();
    roundNumbers.forEach((rn, ri) => {
      const games = fx.filter((f) => f.round === rn);
      let goals = 0, margin = 0, draws = 0;
      for (const f of games) {
        const h = Number(f.result.homeScore ?? 0), a = Number(f.result.awayScore ?? 0);
        goals += h + a; margin += Math.abs(h - a); if (h === a) draws++;
        for (const [t, gf, ga] of [[String(f.homeTeamId), h, a], [String(f.awayTeamId), a, h]] as const) {
          const e = tbl.get(t) ?? (tbl.set(t, { pts: 0, gf: 0, ga: 0 }), tbl.get(t)!);
          e.gf += gf; e.ga += ga; e.pts += gf > ga ? win : gf === ga ? draw : loss;
        }
      }
      rounds.push({ round: rn, games: games.length, goalsPerGame: r1(goals / games.length), avgMargin: r1(margin / games.length), drawPct: Math.round((draws / games.length) * 100) });
      const order = [...tbl].sort((x, y) => y[1].pts - x[1].pts || (y[1].gf - y[1].ga) - (x[1].gf - x[1].ga) || y[1].gf - x[1].gf || x[0].localeCompare(y[0]));
      for (const [t] of tbl) { const arr = posByTeam.get(t) ?? []; while (arr.length < ri) arr.push(null); arr[ri] = order.findIndex((x) => x[0] === t) + 1; posByTeam.set(t, arr); }
    });
    const teams: TeamTrend[] = [...posByTeam].map(([t, arr]) => { while (arr.length < roundNumbers.length) arr.push(arr[arr.length - 1] ?? null); const real = arr.filter((x): x is number => x != null); return { teamId: t, name: o.teamName(t), positions: arr, change: real.length > 1 ? real[0] - real[real.length - 1] : null, best: real.length ? Math.min(...real) : null, worst: real.length ? Math.max(...real) : null }; }).sort((a, b) => (a.positions[a.positions.length - 1] ?? 99) - (b.positions[b.positions.length - 1] ?? 99));
    competitions.push({ id, name: o.names.get(id) ?? id, rounds, roundNumbers, teams });
  }
  competitions.sort((a, b) => a.name.localeCompare(b.name));
  return { season: o.season, competitions, notes: ["Positions after each round, from regular-season results only. Change is places gained (+) or lost (-) from the first round shown.", "Points adjustments and forfeit rules are not replayed, so a position can differ slightly from the official ladder."] };
}
