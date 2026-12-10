// lib/insights/matchstats.ts
// Match statistics for each division or grade of an association's competitions: penalty corner conversion, top scorers
// and the best-on-ground vote points. Pure functions: the loader in server.ts fetches the documents.
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
export const TOP_VOTES = 10;
export const TOP_SCORERS = 10;
export const TOP_CLICKED = 5;

/** A goal scored from a penalty corner: a goal event whose notes say so (the way the scorer marks it). */
export const isPcGoal = (e: Doc): boolean => e.kind === "goal" && /penalty corner/i.test(String(e.notes ?? ""));

export interface PcRow { teamId: string; name: string; awarded: number; goals: number; conversionPct: number | null }
export interface PlayerRow { memberId: string; name: string; teamName: string; points: number; firsts: number }
export interface ScorerRow { memberId: string; name: string; teamName: string; goals: number; pcGoals: number }
export interface StrokeRow { teamId: string; name: string; taken: number; goals: number; conversionPct: number | null }
export interface KeeperRow { memberId: string; name: string; teamName: string; saves: number }
export interface TeamCards { teamId: string; name: string; green: number; yellow: number; red: number }
export interface DivisionStats {
  id: string; name: string; games: number; goals: number;
  pcAwarded: number; pcGoals: number; pcConversionPct: number | null; pcGamesRecorded: number; pcByTeam: PcRow[];
  strokes: { taken: number; goals: number; conversionPct: number | null; byTeam: StrokeRow[] }; saves: number; topKeepers: KeeperRow[]; cardsByTeam: TeamCards[];
  topVotes: PlayerRow[]; topScorers: ScorerRow[]; cards: { green: number; yellow: number; red: number };
}
export interface TournamentStats { id: string; name: string; games: number; goals: number; goalsPerGame: number | null; drawnPct: number | null; shootouts: number; forfeits: number; biggestMargin: number }
export interface MatchStatsReport { season: string; divisions: DivisionStats[]; tournaments: TournamentStats[]; totals: { games: number; goals: number; pcAwarded: number; pcGoals: number; pcConversionPct: number | null }; notes: string[] }

export function matchStatsReport(o: {
  season: string; fixtures: Doc[]; teamStats: Doc[]; rounds: Doc[]; names: Map<string, string>;
  memberName: (id: string) => string; teamName: (id: string) => string;
  tournaments?: { id: string; name: string; fixtures: Doc[] }[];
}): MatchStatsReport {
  const byDiv = new Map<string, Doc[]>();
  for (const f of o.fixtures) { if (String(f.status) !== "completed") continue; const id = String(f.seasonCompetitionId ?? ""); if (!id) continue; (byDiv.get(id) ?? byDiv.set(id, []).get(id)!).push(f); }
  const statsByFixture = new Map<string, Doc[]>();
  for (const s of o.teamStats) (statsByFixture.get(String(s.fixtureId)) ?? statsByFixture.set(String(s.fixtureId), []).get(String(s.fixtureId))!).push(s);
  const roundsByDiv = new Map<string, Doc[]>();
  for (const r of o.rounds) { const id = String(r.seasonCompetitionId ?? ""); if (id) (roundsByDiv.get(id) ?? roundsByDiv.set(id, []).get(id)!).push(r); }

  const divisions: DivisionStats[] = [];
  for (const [id, fx] of byDiv) {
    const d: DivisionStats = { id, name: o.names.get(id) ?? id, games: 0, goals: 0, pcAwarded: 0, pcGoals: 0, pcConversionPct: null, pcGamesRecorded: 0, pcByTeam: [], strokes: { taken: 0, goals: 0, conversionPct: null, byTeam: [] }, saves: 0, topKeepers: [], cardsByTeam: [], topVotes: [], topScorers: [], cards: { green: 0, yellow: 0, red: 0 } };
    const team = new Map<string, PcRow>();
    const row = (tid: string) => team.get(tid) ?? (team.set(tid, { teamId: tid, name: o.teamName(tid), awarded: 0, goals: 0, conversionPct: null }), team.get(tid)!);
    const scorers = new Map<string, ScorerRow>();
    const strokes = new Map<string, StrokeRow>(), keepers = new Map<string, KeeperRow>(), tcards = new Map<string, TeamCards>();
    const bump = <T,>(m: Map<string, T>, k: string, mk: () => T) => m.get(k) ?? (m.set(k, mk()), m.get(k)!);
    for (const f of fx) {
      const res = (f.result ?? {}) as Doc;
      if (String(res.resultType ?? "normal") !== "normal") continue;
      d.games++; d.goals += Number(res.homeScore ?? 0) + Number(res.awayScore ?? 0);
      let recorded = false;
      for (const s of statsByFixture.get(String(f.fixtureId)) ?? []) {
        const n = s.penaltyCornersAwarded?.total;
        if (typeof n === "number") { row(String(s.teamId)).awarded += n; d.pcAwarded += n; recorded = true; }
      }
      if (recorded) d.pcGamesRecorded++;
      for (const e of (f.matchEvents ?? []) as Doc[]) {
        if (e.kind === "green_card") d.cards.green++; else if (e.kind === "yellow_card") d.cards.yellow++; else if (e.kind === "red_card") d.cards.red++;
        if (e.kind === "green_card" || e.kind === "yellow_card" || e.kind === "red_card") {
          const tid = String(e.teamId ?? ""), c = bump(tcards, tid, () => ({ teamId: tid, name: o.teamName(tid), green: 0, yellow: 0, red: 0 }));
          if (e.kind === "green_card") c.green++; else if (e.kind === "yellow_card") c.yellow++; else c.red++;
        }
        if (e.kind === "penalty_stroke_goal" || e.kind === "penalty_stroke_miss") {
          const tid = String(e.teamId ?? ""), s = bump(strokes, tid, () => ({ teamId: tid, name: o.teamName(tid), taken: 0, goals: 0, conversionPct: null }));
          s.taken++; d.strokes.taken++; if (e.kind === "penalty_stroke_goal") { s.goals++; d.strokes.goals++; }
        }
        if (e.kind === "gk_save" && e.memberId) {
          d.saves++;
          bump(keepers, String(e.memberId), () => ({ memberId: String(e.memberId), name: o.memberName(String(e.memberId)), teamName: o.teamName(String(e.teamId ?? "")), saves: 0 })).saves++;
        }
        if (e.kind !== "goal" && e.kind !== "penalty_stroke_goal") continue;
        if (!e.memberId) continue;
        const sc = scorers.get(String(e.memberId)) ?? (scorers.set(String(e.memberId), { memberId: String(e.memberId), name: o.memberName(String(e.memberId)), teamName: o.teamName(String(e.teamId ?? "")), goals: 0, pcGoals: 0 }), scorers.get(String(e.memberId))!);
        sc.goals++;
        if (isPcGoal(e)) { sc.pcGoals++; if (recorded) { row(String(e.teamId)).goals++; d.pcGoals++; } }
      }
    }
    // Conversion only counts games where corners were recorded, so a game with no corner count can't inflate it.
    d.pcConversionPct = pct(d.pcGoals, d.pcAwarded);
    d.pcByTeam = [...team.values()].map((t) => ({ ...t, conversionPct: pct(t.goals, t.awarded) })).filter((t) => t.awarded > 0).sort((a, b) => (b.conversionPct ?? -1) - (a.conversionPct ?? -1) || b.awarded - a.awarded);
    d.strokes.conversionPct = pct(d.strokes.goals, d.strokes.taken);
    d.strokes.byTeam = [...strokes.values()].map((s) => ({ ...s, conversionPct: pct(s.goals, s.taken) })).sort((a, b) => b.taken - a.taken || a.name.localeCompare(b.name));
    d.topKeepers = [...keepers.values()].sort((a, b) => b.saves - a.saves || a.name.localeCompare(b.name)).slice(0, TOP_SCORERS);
    d.cardsByTeam = [...tcards.values()].sort((a, b) => b.red - a.red || b.yellow - a.yellow || b.green - a.green || a.name.localeCompare(b.name));
    d.topScorers = [...scorers.values()].sort((a, b) => b.goals - a.goals || b.pcGoals - a.pcGoals || a.name.localeCompare(b.name)).slice(0, TOP_SCORERS);

    const pts = new Map<string, PlayerRow>();
    for (const r of roundsByDiv.get(id) ?? []) {
      if (r.status !== "closed") continue;
      for (const t of (r.tally ?? []) as Doc[]) {
        const mid = String(t.memberId);
        const cand = ((r.candidates ?? []) as Doc[]).find((c) => String(c.memberId) === mid);
        const p = pts.get(mid) ?? (pts.set(mid, { memberId: mid, name: o.memberName(mid), teamName: String(cand?.teamName ?? (r.kind === "officials" ? "" : r.teamName ?? "")), points: 0, firsts: 0 }), pts.get(mid)!);
        p.points += Number(t.points ?? 0); p.firsts += Number(t.firsts ?? 0);
      }
    }
    d.topVotes = [...pts.values()].sort((a, b) => b.points - a.points || b.firsts - a.firsts || a.name.localeCompare(b.name)).slice(0, TOP_VOTES);
    divisions.push(d);
  }
  divisions.sort((a, b) => a.name.localeCompare(b.name));
  const t = { games: 0, goals: 0, pcAwarded: 0, pcGoals: 0, pcConversionPct: null as number | null };
  for (const d of divisions) { t.games += d.games; t.goals += d.goals; t.pcAwarded += d.pcAwarded; t.pcGoals += d.pcGoals; }
  t.pcConversionPct = pct(t.pcGoals, t.pcAwarded);
  const notes: string[] = [];
  if (divisions.some((d) => d.games && !d.pcGamesRecorded)) notes.push("Penalty corner conversion needs corners awarded to be recorded for each game; divisions with none recorded show a dash.");
  notes.push("Penalty strokes and goalkeeper saves come from the events the scorer records; a game with no events recorded adds nothing, so treat low counts with care.");
  notes.push("A penalty corner goal is a goal whose note says it came from a penalty corner.");
  notes.push("Vote points are the 3-2-1 points from team and umpire votes in closed rounds.");
  const tournaments: TournamentStats[] = (o.tournaments ?? []).map((tn) => {
    let games = 0, goals = 0, drawn = 0, shootouts = 0, forfeits = 0, biggest = 0;
    for (const f of tn.fixtures) {
      const res = (f.result ?? null) as Doc | null; if (!res) continue;
      if (!(f.resultStatus === "approved" || f.status === "completed")) continue;
      const type = String(res.resultType ?? "normal");
      if (type === "forfeit") { forfeits++; continue; }
      if (type !== "normal") continue;
      const h = Number(res.homeScore ?? 0), a = Number(res.awayScore ?? 0);
      games++; goals += h + a; biggest = Math.max(biggest, Math.abs(h - a));
      if (h === a) drawn++;
      if (typeof res.shootoutHomeScore === "number") shootouts++;
    }
    return { id: tn.id, name: tn.name, games, goals, goalsPerGame: games ? Math.round((goals / games) * 10) / 10 : null, drawnPct: pct(drawn, games), shootouts, forfeits, biggestMargin: biggest };
  }).filter((x) => x.games || x.forfeits).sort((a, b) => a.name.localeCompare(b.name));
  if (tournaments.length) notes.push("Tournament games are not scored player by player, so tournaments show team-level numbers only.");
  return { season: o.season, divisions, tournaments, totals: t, notes };
}
