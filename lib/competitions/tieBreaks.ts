// lib/competitions/tieBreaks.ts — how ties are settled, chosen when a competition or tournament is created.
//  • Ladder order: the criteria applied, in order, to teams level on the ladder (points, goal difference, the result of
//    their meeting, goals scored). Teams still level after all of them are flagged so the organisers can decide.
//  • Drawn finals / cross-overs: a sequence of stages played until one team wins (extra time, golden goal, reduced-player
//    extra time, penalty shootout, penalty stroke shootout), e.g. extra time then a stroke shootout.
import { z } from "zod";

// ── Ladder order ──────────────────────────────────────────────────────────────
export const LADDER_CRITERIA = ["points", "gd", "h2h", "gf"] as const;
export type LadderCriterion = (typeof LADDER_CRITERIA)[number];
export const LADDER_CRITERION_LABEL: Record<LadderCriterion, string> = { points: "Highest points", gd: "Best goal difference", h2h: "Winner of their meeting in this competition", gf: "Most goals scored" };
/** Highest points, then goal difference, then who won their meeting, then most goals scored. */
export const DEFAULT_LADDER_ORDER: LadderCriterion[] = ["points", "gd", "h2h", "gf"];
/** What older competitions use (no head-to-head). */
export const LEGACY_LADDER_ORDER: LadderCriterion[] = ["points", "gd", "gf"];

export function validLadderOrder(raw: unknown): { ok: true; value: LadderCriterion[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: "Choose at least one ladder tie-break." };
  const out: LadderCriterion[] = [];
  for (const c of raw) {
    if (!(LADDER_CRITERIA as readonly unknown[]).includes(c)) return { ok: false, error: `Unknown ladder tie-break: ${String(c)}` };
    if (out.includes(c as LadderCriterion)) return { ok: false, error: "Each ladder tie-break can only be used once." };
    out.push(c as LadderCriterion);
  }
  if (out[0] !== "points") return { ok: false, error: "Points always come first." };
  return { ok: true, value: out };
}

// ── Drawn knockout matches ────────────────────────────────────────────────────
export const ExtraTimeStageSchema = z.object({ type: z.literal("extra_time"), minutesEachWay: z.number().int().min(1).max(30), goldenGoal: z.boolean() }).strict();
/** Periods of `periodMinutes`; `removePerPeriod` players come off each team every period until `finalPlayers` a side, then sudden death. */
export const ReducedExtraTimeStageSchema = z.object({ type: z.literal("reduced_extra_time"), periodMinutes: z.number().int().min(1).max(15), startPlayers: z.number().int().min(4).max(11), removePerPeriod: z.number().int().min(1).max(4), finalPlayers: z.number().int().min(2).max(6) }).strict();
export const ShootoutStageSchema = z.object({ type: z.literal("shootout"), kind: z.enum(["penalty_shootout", "stroke_shootout"]), takers: z.number().int().min(1).max(11), suddenDeath: z.boolean() }).strict();
export const KnockoutStageSchema = z.discriminatedUnion("type", [ExtraTimeStageSchema, ReducedExtraTimeStageSchema, ShootoutStageSchema]);
export type KnockoutStage = z.infer<typeof KnockoutStageSchema>;
export const KnockoutTieBreakSchema = z.array(KnockoutStageSchema).max(4);

export function validKnockoutTieBreak(raw: unknown): { ok: true; value: KnockoutStage[] } | { ok: false; error: string } {
  const r = KnockoutTieBreakSchema.safeParse(raw);
  if (!r.success) return { ok: false, error: "Check the tie-break stages: " + (r.error.issues[0]?.message ?? "invalid") };
  const s = r.data;
  const shootout = s.findIndex((x) => x.type === "shootout");
  if (shootout >= 0 && shootout !== s.length - 1) return { ok: false, error: "A shootout has to be the last stage." };
  if (s.filter((x) => x.type === "shootout").length > 1) return { ok: false, error: "Use only one shootout." };
  const rx = s.findIndex((x) => x.type === "reduced_extra_time");
  if (s[rx]?.type === "reduced_extra_time") { const x = s[rx] as z.infer<typeof ReducedExtraTimeStageSchema>; if (x.finalPlayers >= x.startPlayers) return { ok: false, error: "Reduced-player extra time must finish with fewer players than it starts with." }; }
  const gg = s.findIndex((x) => x.type === "extra_time" && x.goldenGoal);
  if (gg >= 0 && s.slice(gg + 1).some((x) => x.type === "extra_time" || x.type === "reduced_extra_time")) return { ok: false, error: "Nothing can follow a golden-goal period except a shootout." };
  return { ok: true, value: s };
}

export function describeStage(x: KnockoutStage): string {
  if (x.type === "extra_time") return `Extra time, ${x.minutesEachWay} minutes each way${x.goldenGoal ? " (golden goal: first goal wins)" : ""}`;
  if (x.type === "reduced_extra_time") {
    const steps: number[] = [];
    for (let n = x.startPlayers - x.removePerPeriod; n > x.finalPlayers; n -= x.removePerPeriod) steps.push(n);
    return `Extra time in ${x.periodMinutes}-minute periods, ${x.removePerPeriod} players off each team every period (${[...steps, x.finalPlayers].map((n) => `${n} v ${n}`).join(", ")}), then sudden-death goal at ${x.finalPlayers} v ${x.finalPlayers}`;
  }
  const what = x.kind === "stroke_shootout" ? "Penalty stroke shootout" : "Penalty shootout";
  return `${what}: ${x.takers} taken by each team${x.suddenDeath ? ", then sudden death one each" : ""}`;
}
export function describeKnockoutTieBreak(s: KnockoutStage[] | null | undefined): string {
  return s?.length ? s.map((x, i) => `${i + 1}. ${describeStage(x)}`).join(" → ") : "No tie-break configured: a drawn final or cross-over is decided by the organisers.";
}

const ET = (minutesEachWay: number, goldenGoal = false): KnockoutStage => ({ type: "extra_time", minutesEachWay, goldenGoal });
const SO = (kind: "penalty_shootout" | "stroke_shootout" = "stroke_shootout"): KnockoutStage => ({ type: "shootout", kind, takers: 5, suddenDeath: true });
export const KNOCKOUT_PRESETS: { key: string; label: string; stages: KnockoutStage[] }[] = [
  { key: "none", label: "None (organisers decide)", stages: [] },
  { key: "et_stroke", label: "Extra time, then stroke shootout (traditional)", stages: [ET(5), SO("stroke_shootout")] },
  { key: "et_golden", label: "Golden-goal extra time", stages: [ET(5, true)] },
  { key: "et_golden_so", label: "Golden-goal extra time, then shootout", stages: [ET(5, true), SO("penalty_shootout")] },
  { key: "so", label: "Penalty shootout", stages: [SO("penalty_shootout")] },
  { key: "stroke_so", label: "Penalty stroke shootout", stages: [SO("stroke_shootout")] },
  { key: "reduced", label: "Extra time down to 3 v 3, sudden death", stages: [{ type: "reduced_extra_time", periodMinutes: 5, startPlayers: 11, removePerPeriod: 2, finalPlayers: 3 }] },
];

// ── Ranking ───────────────────────────────────────────────────────────────────
type Doc = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : null);

/** Who won a counted fixture (forfeits go to the other team; a level game is won on a shootout only when shootouts are in use). */
export function matchWinner(f: Doc, shootouts: boolean): string | null {
  const r = (f.result ?? null) as Doc | null;
  if (!r) return null;
  const home = String(f.homeTeamId ?? ""), away = String(f.awayTeamId ?? "");
  const type = String(r.resultType ?? "normal");
  if (type === "abandoned") return null;
  if (type === "forfeit") { const loser = String(r.forfeitingTeamId ?? ""); return loser === home ? away : loser === away ? home : null; }
  const hs = num(r.homeScore) ?? 0, as = num(r.awayScore) ?? 0;
  if (hs !== as) return hs > as ? home : away;
  if (!shootouts) return null;
  const sh = num(r.shootoutHomeScore), sa = num(r.shootoutAwayScore);
  return sh !== null && sa !== null && sh !== sa ? (sh > sa ? home : away) : null;
}

export interface RankRow { teamId: string; pts: number; gd: number; gf: number }
/**
 * Order rows by the criteria in turn. Within a group still level, the next criterion applies; head-to-head counts each team's
 * wins in matches between the teams in that group. Returns the ordered rows and the ids that are still level after every criterion.
 */
export function rankByCriteria<T extends RankRow>(rows: T[], order: LadderCriterion[], ctx: { fixtures: Doc[]; shootouts: boolean; label?: (id: string) => string }): { rows: T[]; level: Set<string> } {
  const level = new Set<string>();
  const name = (id: string) => ctx.label?.(id) ?? id;
  const split = (group: T[], keys: LadderCriterion[]): T[] => {
    if (group.length <= 1) return group;
    if (keys.length === 0) { group.forEach((g) => level.add(g.teamId)); return [...group].sort((a, b) => name(a.teamId).localeCompare(name(b.teamId))); }
    const [k, ...rest] = keys;
    let metric: (r: T) => number;
    if (k === "h2h") {
      const ids = new Set(group.map((g) => g.teamId));
      const wins = new Map<string, number>();
      for (const f of ctx.fixtures) {
        if (!ids.has(String(f.homeTeamId)) || !ids.has(String(f.awayTeamId))) continue;
        const w = matchWinner(f, ctx.shootouts);
        if (w) wins.set(w, (wins.get(w) ?? 0) + 1);
      }
      metric = (r) => wins.get(r.teamId) ?? 0;
    } else metric = k === "points" ? (r) => r.pts : k === "gd" ? (r) => r.gd : (r) => r.gf;
    const buckets = new Map<number, T[]>();
    for (const r of group) { const v = metric(r); buckets.set(v, [...(buckets.get(v) ?? []), r]); }
    return [...buckets.entries()].sort((a, b) => b[0] - a[0]).flatMap(([, g]) => split(g, rest));
  };
  return { rows: split(rows, order), level };
}
