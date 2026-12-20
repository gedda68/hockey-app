// lib/competitions/ladderView.ts — a season competition's ladder in the shape the ladder tables show: compact and extended
// views, shootout wins/losses kept apart from normal wins/losses (only when the competition uses shootouts), a day and games
// footer and the points system in force.
import { withStandardPoints, type PointsSystem } from "./pointsSystem";
import { describeKnockoutTieBreak, validKnockoutTieBreak } from "./tieBreaks";
import type { Ladder, LadderMeta, LadderRow } from "@/lib/tournaments/ladders";

type Doc = Record<string, unknown>;
export interface SeasonLadderTeam { teamId?: string; club: string; icon?: string; pos?: number; p?: number; w?: number; d?: number; l?: number; goalsFor?: number; goalsAgainst?: number; gd?: number; pts: number; level?: boolean; href?: string | null }

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : null);
const isFinals = (f: Doc) => typeof f.matchLevel === "string" && /^finals?$/i.test(f.matchLevel.trim());
const counts = (f: Doc, requiresApproval: boolean) => (requiresApproval ? f.resultStatus === "approved" : f.status === "completed") && !!f.result && !isFinals(f);

/** Shootout wins and losses per team: drawn matches decided on a shootout. Empty unless the competition uses shootouts. */
export function shootoutCounts(fixtures: Doc[], requiresApproval: boolean, shootouts: boolean): Map<string, { sw: number; sl: number }> {
  const out = new Map<string, { sw: number; sl: number }>();
  if (!shootouts) return out;
  const bump = (id: string, k: "sw" | "sl") => out.set(id, { sw: (out.get(id)?.sw ?? 0) + (k === "sw" ? 1 : 0), sl: (out.get(id)?.sl ?? 0) + (k === "sl" ? 1 : 0) });
  for (const f of fixtures) {
    if (!counts(f, requiresApproval)) continue;
    const r = f.result as Doc;
    if ((r.resultType ?? "normal") !== "normal" || num(r.homeScore) !== num(r.awayScore)) continue;
    const sh = num(r.shootoutHomeScore), sa = num(r.shootoutAwayScore);
    if (sh === null || sa === null || sh === sa) continue;
    const [w, l] = sh > sa ? [String(f.homeTeamId), String(f.awayTeamId)] : [String(f.awayTeamId), String(f.homeTeamId)];
    bump(w, "sw"); bump(l, "sl");
  }
  return out;
}

/** Games counted, the number of match days played so far, and the date of the latest result. */
export function seasonLadderMeta(fixtures: Doc[], requiresApproval: boolean): LadderMeta {
  const done = fixtures.filter((f) => counts(f, requiresApproval) && (f.result as Doc).resultType !== "abandoned");
  const dates = done.map((f) => String(f.scheduledStart ?? "").slice(0, 10)).filter(Boolean);
  const days = new Set(dates);
  const asOf = dates.length ? [...dates].sort()[dates.length - 1] : null;
  return { gamesPlayed: done.length, day: days.size || null, asOf };
}

export const FORM_GAMES = 5;
const isPlaceholder = (id: unknown) => typeof id === "string" && id.startsWith("slot:");

/** Last results (oldest first) and the next game for each team, from regular-season fixtures only. */
export function formAndNext(fixtures: Doc[], teams: SeasonLadderTeam[], requiresApproval: boolean, seasonCompetitionId: string, now: Date = new Date()): Map<string, { form: ("W" | "D" | "L")[]; next: LadderRow["next"] }> {
  const logo = new Map(teams.map((t) => [t.teamId ?? t.club, t.icon ?? null]));
  const name = new Map(teams.map((t) => [t.teamId ?? t.club, t.club]));
  const when = (f: Doc) => String(f.scheduledStart ?? "");
  const regular = fixtures.filter((f) => !isFinals(f) && !isPlaceholder(f.homeTeamId) && !isPlaceholder(f.awayTeamId));
  const played = regular.filter((f) => counts(f, requiresApproval) && (f.result as Doc).resultType !== "abandoned").sort((a, b) => when(a).localeCompare(when(b)) || num(a.round)! - num(b.round)!);
  const upcoming = regular.filter((f) => !f.result && !["completed", "cancelled", "postponed"].includes(String(f.status ?? "")) && (!when(f) || new Date(when(f)).getTime() >= now.getTime() - 3 * 3600_000)).sort((a, b) => (when(a) || "9").localeCompare(when(b) || "9") || (num(a.round) ?? 0) - (num(b.round) ?? 0));
  const out = new Map<string, { form: ("W" | "D" | "L")[]; next: LadderRow["next"] }>();
  const get = (id: string) => out.get(id) ?? (out.set(id, { form: [], next: null }), out.get(id)!);
  for (const f of played) {
    const r = f.result as Doc, h = String(f.homeTeamId), a = String(f.awayTeamId);
    let hr: "W" | "D" | "L";
    if (r.resultType === "forfeit" && r.forfeitingTeamId) hr = String(r.forfeitingTeamId) === h ? "L" : "W";
    else { const hs = num(r.homeScore), as = num(r.awayScore); if (hs === null || as === null) continue; hr = hs > as ? "W" : hs < as ? "L" : "D"; }
    get(h).form.push(hr); get(a).form.push(hr === "W" ? "L" : hr === "L" ? "W" : "D");
  }
  for (const f of upcoming) {
    const h = String(f.homeTeamId), a = String(f.awayTeamId);
    for (const [me, opp, home] of [[h, a, true], [a, h, false]] as const) {
      const e = get(me);
      if (e.next) continue;
      const q = new URLSearchParams({ view: "upcoming", seasonCompetitionId, teamId: me, round: f.round != null ? String(f.round) : "All", status: "All" });
      e.next = { href: `/competitions/matches?${q.toString()}`, opponent: name.get(opp) ?? opp, logo: logo.get(opp) ?? null, when: when(f) || null, home };
    }
  }
  for (const v of out.values()) v.form = v.form.slice(-FORM_GAMES);
  return out;
}

export interface SeasonLadderView { ladders: Ladder[]; meta: LadderMeta; points: PointsSystem; shootouts: boolean; title: string; knockoutTieBreak: string; ladderOrder: string[]; /** Full season competitions show Form and Next in the extended ladder. */ formAndNext: boolean }

export function buildSeasonLadderView(o: { teams: SeasonLadderTeam[]; fixtures: Doc[]; sc: Doc; title: string; label: string; finalsPlaces?: number; zones?: Map<string, "promotion" | "relegation">; zoneNote?: string }): SeasonLadderView {
  const rules = (o.sc.ladderRules ?? {}) as Doc;
  const requiresApproval = Boolean(o.sc.resultApprovalRequired);
  const shootouts = rules.shootouts === true;
  const points = withStandardPoints({ ...(rules as Partial<PointsSystem>), shootouts });
  const so = shootoutCounts(o.fixtures, requiresApproval, shootouts);
  const fn = formAndNext(o.fixtures, o.teams, requiresApproval, String(o.sc.seasonCompetitionId ?? ""));
  const rows: LadderRow[] = o.teams.map((t, i) => {
    const id = t.teamId ?? t.club, c = so.get(id) ?? { sw: 0, sl: 0 }, x = fn.get(id);
    return { ...(o.zones?.get(id) ? { zone: o.zones.get(id) } : {}), pos: t.pos ?? i + 1, entryId: id, teamName: t.club, logo: t.icon ?? null, p: t.p ?? 0, w: (t.w ?? 0) - c.sw, sw: c.sw, d: t.d ?? 0, sl: c.sl, l: (t.l ?? 0) - c.sl, gf: t.goalsFor ?? 0, ga: t.goalsAgainst ?? 0, gd: t.gd ?? 0, pts: t.pts, adjustment: 0, ...(t.level ? { level: true } : {}), href: t.href ?? null, form: x?.form ?? [], next: x?.next ?? null };
  });
  const k = validKnockoutTieBreak(o.sc.knockoutTieBreak);
  return {
    ladders: [{ key: "ladder", label: o.label, rows, ...(o.finalsPlaces ? { finalsPlaces: o.finalsPlaces } : {}), ...(o.zones?.size && o.zoneNote ? { zoneNote: o.zoneNote } : {}) }],
    meta: seasonLadderMeta(o.fixtures, requiresApproval), points, shootouts, title: o.title, formAndNext: true,
    knockoutTieBreak: describeKnockoutTieBreak(k.ok ? k.value : null),
    ladderOrder: Array.isArray(rules.tieBreakers) ? (rules.tieBreakers as string[]) : ["points", "gd", "gf"],
  };
}
