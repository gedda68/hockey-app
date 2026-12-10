// lib/tournaments/ladders.ts — pool and division ladders for a representative tournament, built from its fixtures.
// Points deductions decided by a panel (stored on the tournament as `pointsAdjustments`) are applied on top.
import { accumulateStandingsRowsFromFixtures, type LadderRules } from "@/lib/competitions/standings";
import { applyPointsAdjustments, type PointsAdjustment } from "@/lib/competitions/pointsAdjustments";

type Doc = Record<string, unknown>;
export interface LadderRow { pos: number; entryId: string; teamName: string; p: number; w: number; d: number; l: number; gf: number; ga: number; gd: number; pts: number; adjustment: number }
export interface Ladder { key: string; label: string; rows: LadderRow[] }

/** Ladder per pool (within a division, if any). Only pool-phase fixtures count; knockout games do not. */
export function computeTournamentLadders(fixtures: Doc[], opts: { ladderRules?: LadderRules | null; requiresApproval: boolean; adjustments?: PointsAdjustment[] | null; names?: Map<string, string> }): Ladder[] {
  const groups = new Map<string, { label: string; fixtures: Doc[] }>();
  for (const f of fixtures) {
    if (f.phase !== "pool" || !f.homeEntryId || !f.awayEntryId) continue;
    const label = String(f.poolLabel ?? "Pool"), div = f.divisionId ? String(f.divisionId) : "";
    const key = `${div}|${String(f.poolId ?? label)}`;
    const g = groups.get(key) ?? { label: div ? `${div} · ${label}` : label, fixtures: [] };
    // The ladder is keyed by entry, so present each fixture with its entries as the team ids.
    g.fixtures.push({ ...f, homeTeamId: f.homeEntryId, awayTeamId: f.awayEntryId, matchLevel: null, _hn: f.homeTeamName, _an: f.awayTeamName });
    groups.set(key, g);
  }
  const out: Ladder[] = [];
  for (const [key, g] of groups) {
    const rowMap = accumulateStandingsRowsFromFixtures(g.fixtures, opts.ladderRules, opts.requiresApproval);
    const names = new Map(opts.names ?? []);
    for (const f of g.fixtures) { if (!names.has(String(f.homeTeamId)) && f._hn) names.set(String(f.homeTeamId), String(f._hn)); if (!names.has(String(f.awayTeamId)) && f._an) names.set(String(f.awayTeamId), String(f._an)); }
    const mine = (opts.adjustments ?? []).filter((a) => rowMap.has(a.teamId));
    const adj = new Map<string, number>();
    for (const a of mine) adj.set(a.teamId, (adj.get(a.teamId) ?? 0) + a.points);
    applyPointsAdjustments(rowMap, mine);
    const rows = [...rowMap.values()].map((r) => ({ ...r, gd: r.gf - r.ga }))
      .sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || String(names.get(a.teamId) ?? a.teamId).localeCompare(String(names.get(b.teamId) ?? b.teamId)))
      .map((r, i): LadderRow => ({ pos: i + 1, entryId: r.teamId, teamName: names.get(r.teamId) ?? r.teamId, p: r.p, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga, gd: r.gd, pts: r.pts, adjustment: adj.get(r.teamId) ?? 0 }));
    out.push({ key, label: g.label, rows });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}
