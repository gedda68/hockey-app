// lib/tournaments/ladders.ts — pool and division ladders for a representative tournament, built from its fixtures.
// Points deductions decided by a panel (stored on the tournament as `pointsAdjustments`) are applied on top.
import { accumulateStandingsRowsFromFixtures, type LadderRules } from "@/lib/competitions/standings";
import { DEFAULT_LADDER_ORDER, rankByCriteria, type LadderCriterion } from "@/lib/competitions/tieBreaks";
import { applyPointsAdjustments, type PointsAdjustment } from "@/lib/competitions/pointsAdjustments";

type Doc = Record<string, unknown>;
export interface LadderRow { pos: number; entryId: string; teamName: string; logo?: string | null; p: number; w: number; /** Drawn, then won on a shootout. */ sw: number; d: number; /** Drawn, then lost on a shootout. */ sl: number; l: number; gf: number; ga: number; gd: number; pts: number; adjustment: number; /** Still level after every tie-break. */ level?: boolean; /** Where selecting the team goes. */ href?: string | null; /** In a promotion or relegation place (only when the competition has switched that on). */ zone?: "promotion" | "relegation"; /** Last results, oldest first (season ladders only). */ form?: ("W" | "D" | "L")[]; /** The team's next game: opponent's icon, linking to it (season ladders only). */ next?: { href: string; opponent: string; logo?: string | null; when?: string | null; home: boolean } | null }
export interface Ladder { key: string; label: string; rows: LadderRow[]; /** Top places that qualify for finals (highlighted). */ finalsPlaces?: number; /** Words for the promotion and relegation places, shown under the ladder. */ zoneNote?: string }
/** Shown under an extended ladder: how far the tournament has got. */
export interface LadderMeta { gamesPlayed: number; /** Tournament day (1 = first day) of the latest counted result. */ day: number | null; asOf: string | null }

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : null);
const counted = (f: Doc, requiresApproval: boolean) => (requiresApproval ? f.resultStatus === "approved" : f.status === "completed") && !!f.result;

/** A drawn match settled by a shootout: who won and who lost it. */
function shootoutOutcome(f: Doc): { winner: string; loser: string } | null {
  const r = f.result as Doc | undefined;
  if (!r || (r.resultType ?? "normal") !== "normal" || num(r.homeScore) !== num(r.awayScore)) return null;
  const sh = num(r.shootoutHomeScore), sa = num(r.shootoutAwayScore);
  if (sh === null || sa === null || sh === sa) return null;
  return sh > sa ? { winner: String(f.homeTeamId), loser: String(f.awayTeamId) } : { winner: String(f.awayTeamId), loser: String(f.homeTeamId) };
}

/** Games played, the tournament day and the date of the latest result across the pool fixtures. */
export function ladderMeta(fixtures: Doc[], opts: { requiresApproval: boolean; startDate?: string | null }): LadderMeta {
  const done = fixtures.filter((f) => f.phase === "pool" && f.homeEntryId && f.awayEntryId && counted(f, opts.requiresApproval) && (f.result as Doc).resultType !== "abandoned");
  const dates = done.map((f) => String(f.scheduledStart ?? "").slice(0, 10)).filter(Boolean).sort();
  const asOf = dates.length ? dates[dates.length - 1] : null;
  const start = String(opts.startDate ?? "").slice(0, 10);
  const day = asOf && start ? Math.max(1, Math.round((Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1) : null;
  return { gamesPlayed: done.length, day, asOf };
}

/** Ladder per pool (within a division, if any). Only pool-phase fixtures count; knockout games do not. */
export function computeTournamentLadders(fixtures: Doc[], opts: { ladderRules?: LadderRules | null; requiresApproval: boolean; adjustments?: PointsAdjustment[] | null; names?: Map<string, string>; logos?: Map<string, string>; /** Drawn matches go to a shootout; without this a recorded shootout is ignored. */ shootouts?: boolean; /** Ladder tie-breaks in order; defaults to points, goal difference, head-to-head, goals for. */ order?: LadderCriterion[] }): Ladder[] {
  const groups = new Map<string, { label: string; fixtures: Doc[] }>();
  for (const f of fixtures) {
    if (f.phase !== "pool" || !f.homeEntryId || !f.awayEntryId) continue;
    const label = String(f.poolLabel ?? "Pool"), div = f.divisionId ? String(f.divisionId) : "";
    const key = `${div}|${String(f.poolId ?? label)}`;
    const g = groups.get(key) ?? { label: div ? `${div} · ${label}` : label, fixtures: [] };
    // The ladder is keyed by entry, so present each fixture with its entries as the team ids.
    const r = f.result as Doc | null | undefined;
    const result = !opts.shootouts && r ? { ...r, shootoutHomeScore: null, shootoutAwayScore: null } : r;
    g.fixtures.push({ ...f, result, homeTeamId: f.homeEntryId, awayTeamId: f.awayEntryId, matchLevel: null, _hn: f.homeTeamName, _an: f.awayTeamName });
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
    const so = new Map<string, { sw: number; sl: number }>();
    for (const f of g.fixtures) {
      if (!counted(f, opts.requiresApproval)) continue;
      const o = shootoutOutcome(f);
      if (!o) continue;
      so.set(o.winner, { sw: (so.get(o.winner)?.sw ?? 0) + 1, sl: so.get(o.winner)?.sl ?? 0 });
      so.set(o.loser, { sw: so.get(o.loser)?.sw ?? 0, sl: (so.get(o.loser)?.sl ?? 0) + 1 });
    }
    const counting = g.fixtures.filter((f) => counted(f, opts.requiresApproval));
    const ranked = rankByCriteria([...rowMap.values()].map((r) => ({ ...r, gd: r.gf - r.ga })), opts.order ?? DEFAULT_LADDER_ORDER, { fixtures: counting, shootouts: Boolean(opts.shootouts), label: (id) => String(names.get(id) ?? id) });
    const rows = ranked.rows
      .map((r, i): LadderRow => ({ pos: i + 1, entryId: r.teamId, teamName: names.get(r.teamId) ?? r.teamId, logo: opts.logos?.get(r.teamId) ?? null, p: r.p, w: r.w - (so.get(r.teamId)?.sw ?? 0), sw: so.get(r.teamId)?.sw ?? 0, d: r.d, sl: so.get(r.teamId)?.sl ?? 0, l: r.l - (so.get(r.teamId)?.sl ?? 0), gf: r.gf, ga: r.ga, gd: r.gd, pts: r.pts, adjustment: adj.get(r.teamId) ?? 0, ...(ranked.level.has(r.teamId) ? { level: true } : {}) }));
    out.push({ key, label: g.label, rows });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}
