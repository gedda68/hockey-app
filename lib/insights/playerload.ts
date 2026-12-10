// lib/insights/playerload.ts
// Games played per player: who carries the load and who is named but never plays, from match-day line-ups. Pure functions.
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const r1 = (n: number) => Math.round(n * 10) / 10;
export const HEAVY_PCT = 90;
export const LIGHT_PCT = 25;
export const MIN_GAMES_FOR_FLAGS = 4;

export interface PlayerLoad { memberId: string; name: string; teamId: string; team: string; club: string; played: number; named: number; teamGames: number; pct: number }
export interface TeamLoad { teamId: string; team: string; club: string; games: number; players: number; avgGames: number | null; heavy: number; light: number; unused: number }
export interface PlayerLoadReport { season: string; teams: TeamLoad[]; heaviest: PlayerLoad[]; lightest: PlayerLoad[]; unused: PlayerLoad[]; summary: { teams: number; players: number; heavy: number; light: number; unused: number }; notes: string[] }

export function playerLoadReport(o: { season: string; fixtures: Doc[]; lineups: Doc[]; teams: Map<string, { name: string; club: string }>; memberName: (id: string) => string }): PlayerLoadReport {
  const done = o.fixtures.filter((f) => String(f.status) === "completed" && (f.result?.resultType ?? "normal") === "normal");
  const doneIds = new Set(done.map((f) => String(f.fixtureId)));
  const teamGames = new Map<string, number>();
  for (const f of done) for (const t of [f.homeTeamId, f.awayTeamId]) if (t) teamGames.set(String(t), (teamGames.get(String(t)) ?? 0) + 1);
  const per = new Map<string, PlayerLoad>();
  for (const l of o.lineups) {
    if (!doneIds.has(String(l.fixtureId))) continue;
    const tid = String(l.teamId); const info = o.teams.get(tid); if (!info) continue;
    for (const p of (l.players ?? []) as Doc[]) {
      if (!p?.memberId) continue;
      const key = `${tid}|${p.memberId}`;
      const e = per.get(key) ?? (per.set(key, { memberId: String(p.memberId), name: o.memberName(String(p.memberId)), teamId: tid, team: info.name, club: info.club, played: 0, named: 0, teamGames: teamGames.get(tid) ?? 0, pct: 0 }), per.get(key)!);
      e.named++; if (!p.didNotPlay) e.played++;
    }
  }
  const all = [...per.values()].map((p) => ({ ...p, pct: p.teamGames ? Math.round((p.played / p.teamGames) * 100) : 0 }));
  const flagged = (p: PlayerLoad) => p.teamGames >= MIN_GAMES_FOR_FLAGS;
  const teams: TeamLoad[] = [];
  for (const [tid, info] of o.teams) {
    const ps = all.filter((p) => p.teamId === tid); const games = teamGames.get(tid) ?? 0;
    if (!games && !ps.length) continue;
    const used = ps.filter((p) => p.played > 0);
    teams.push({ teamId: tid, team: info.name, club: info.club, games, players: used.length, avgGames: used.length ? r1(used.reduce((s, p) => s + p.played, 0) / used.length) : null, heavy: ps.filter((p) => flagged(p) && p.pct >= HEAVY_PCT).length, light: used.filter((p) => flagged(p) && p.pct < LIGHT_PCT).length, unused: ps.filter((p) => flagged(p) && p.played === 0 && p.named > 0).length });
  }
  teams.sort((a, b) => a.club.localeCompare(b.club) || a.team.localeCompare(b.team));
  const heaviest = all.filter((p) => p.played > 0).sort((a, b) => b.played - a.played || b.pct - a.pct || a.name.localeCompare(b.name)).slice(0, 15);
  const lightest = all.filter((p) => flagged(p) && p.played > 0 && p.pct < LIGHT_PCT).sort((a, b) => a.pct - b.pct || a.name.localeCompare(b.name)).slice(0, 15);
  const unused = all.filter((p) => flagged(p) && p.played === 0).sort((a, b) => b.named - a.named || a.name.localeCompare(b.name)).slice(0, 30);
  return {
    season: o.season, teams, heaviest, lightest, unused,
    summary: { teams: teams.length, players: new Set(all.filter((p) => p.played > 0).map((p) => p.memberId)).size, heavy: teams.reduce((s, t) => s + t.heavy, 0), light: teams.reduce((s, t) => s + t.light, 0), unused: teams.reduce((s, t) => s + t.unused, 0) },
    notes: [`Heavy load is a player in ${HEAVY_PCT}% or more of the team's games; light is under ${LIGHT_PCT}%. Flags need ${MIN_GAMES_FOR_FLAGS} or more team games.`, "Games are counted from match-day line-ups, so a team that does not record line-ups does not appear."],
  };
}
