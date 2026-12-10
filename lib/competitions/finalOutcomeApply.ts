// lib/competitions/finalOutcomeApply.ts — shared by the season and representative result routes: turns what an administrator
// entered for a final (full-time score, extra-time periods, shootout, or a declared draw) into the result to store and the
// `finalDecision` record saved on the fixture.
import { settleFinal, type FinalDecision } from "./finalOutcome";
import { isPlacingGame } from "./placings";
import type { KnockoutStage } from "./tieBreaks";
import { validKnockoutTieBreak } from "./tieBreaks";

type Doc = Record<string, unknown>;
export interface ApplyInput {
  fixture: Doc;
  result: Doc;
  knockoutTieBreak: unknown;
  takers: number;
  extraTime?: { home: number; away: number }[];
  shootoutRounds?: unknown;
  declareDraw?: { reason?: unknown } | null;
}
export type Applied = { ok: false; error: string } | { ok: true; result: Doc; decision: FinalDecision | null | undefined; shootoutDetail?: Doc };

export function applyFinalOutcome(i: ApplyInput): Applied {
  const type = String(i.result.resultType ?? "normal");
  const h = i.result.homeScore, a = i.result.awayScore;
  // No score in this request (a status-only change) or not a played result: leave any record alone.
  if (type !== "normal" || typeof h !== "number" || typeof a !== "number") return { ok: true, result: i.result, decision: undefined };
  const v = validKnockoutTieBreak(i.knockoutTieBreak);
  const stages: KnockoutStage[] = v.ok ? v.value : [];
  const s = settleFinal({ stages, regulation: { home: h, away: a }, periods: i.extraTime, shootoutRounds: i.shootoutRounds, takers: i.takers, declareDraw: i.declareDraw ?? null, isPlacingGame: isPlacingGame(i.fixture) });
  if (!s.ok) return s;
  const result: Doc = { ...i.result, homeScore: s.scores.home, awayScore: s.scores.away };
  if (s.shootout) { result.shootoutHomeScore = s.shootout.home; result.shootoutAwayScore = s.shootout.away; }
  const so = s.decision?.shootout;
  return { ok: true, result, decision: s.decision, shootoutDetail: so ? { first: so.first, suddenDeath: so.suddenDeath, takers: so.takers } : undefined };
}

/** A declared draw settles a placing game: no winner is needed. */
export const isDeclaredDraw = (d: unknown): boolean => (d as { decidedBy?: string } | null | undefined)?.decidedBy === "declared_draw";
