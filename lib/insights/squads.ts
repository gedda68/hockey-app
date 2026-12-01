// lib/insights/squads.ts
// Squad health: every team's players against the minimum, so teams at risk of folding show up before round one.

export interface SquadRow { club: string; team: string; grade: string; players: number; short: number; status: "ok" | "tight" | "short" | "empty" }
export interface SquadReport { minSquad: number; rows: SquadRow[]; summary: { teams: number; short: number; tight: number; playersNeeded: number } }

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** "Tight" is one or two above the minimum: one injury from short. */
export function squadReport(rosters: Doc[], clubNames: Map<string, string>, minSquad: number): SquadReport {
  const rows: SquadRow[] = [];
  for (const r of rosters) for (const t of (r.teams as Doc[] | undefined) ?? []) {
    const players = ((t.players as unknown[] | undefined) ?? []).length;
    const grade = [r.category, r.division, r.gender].filter(Boolean).join(" ") || String(r.grade ?? "");
    const short = Math.max(0, minSquad - players);
    rows.push({ club: clubNames.get(String(r.clubId)) ?? String(r.clubId ?? ""), team: String(t.name ?? "Team"), grade, players, short, status: players === 0 ? "empty" : short > 0 ? "short" : players <= minSquad + 2 ? "tight" : "ok" });
  }
  const order = { empty: 0, short: 1, tight: 2, ok: 3 } as const;
  rows.sort((a, b) => order[a.status] - order[b.status] || a.players - b.players || a.club.localeCompare(b.club) || a.team.localeCompare(b.team));
  return { minSquad, rows, summary: { teams: rows.length, short: rows.filter((x) => x.status === "short" || x.status === "empty").length, tight: rows.filter((x) => x.status === "tight").length, playersNeeded: rows.reduce((s, x) => s + x.short, 0) } };
}
