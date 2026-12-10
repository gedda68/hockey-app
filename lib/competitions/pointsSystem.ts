// lib/competitions/pointsSystem.ts — the points a competition or tournament awards, set when it is created.
// Standard is 3 for a win, 1 for a draw, 0 for a loss. A drawn match decided by a shootout can pay differently
// (for example 4 for a win, 1 for a draw and a bonus point for winning the shootout: shootout win 2, loss 1).
import { z } from "zod";
import type { LadderRules } from "./standings";

const pts = z.number().int().min(-10).max(20);

export const PointsSystemSchema = z.object({
  pointsWin: pts, pointsDraw: pts, pointsLoss: pts,
  pointsForfeitWin: pts, pointsForfeitLoss: pts,
  pointsShootoutWin: pts, pointsShootoutLoss: pts,
  /** Drawn matches are settled by a shootout, so the ladder shows shootout wins and losses. Off by default. */
  shootouts: z.boolean().optional(),
}).strict();
export type PointsSystem = z.infer<typeof PointsSystemSchema>;

export const STANDARD_POINTS: PointsSystem = { pointsWin: 3, pointsDraw: 1, pointsLoss: 0, pointsForfeitWin: 3, pointsForfeitLoss: 0, pointsShootoutWin: 2, pointsShootoutLoss: 1, shootouts: false };
/** 4 for a win, 1 for a draw, and an extra point to the team that wins the shootout. */
export const SHOOTOUT_BONUS_POINTS: PointsSystem = { pointsWin: 4, pointsDraw: 1, pointsLoss: 0, pointsForfeitWin: 4, pointsForfeitLoss: 0, pointsShootoutWin: 2, pointsShootoutLoss: 1, shootouts: true };

/** The ladder rules for a points system (shootout points also apply to extra time). */
export function ladderRulesFrom(p: PointsSystem): LadderRules {
  // Without shootouts a drawn match is simply a draw.
  const { shootouts, ...pts } = p;
  const win = shootouts ? p.pointsShootoutWin : p.pointsDraw, loss = shootouts ? p.pointsShootoutLoss : p.pointsDraw;
  return { ...pts, pointsShootoutWin: win, pointsShootoutLoss: loss, pointsOvertimeWin: win, pointsOvertimeLoss: loss };
}

/** A plain-language summary, e.g. "Win 4 · draw 1 · loss 0 · drawn match won on a shootout: 2 (loser 1)". */
export function describePoints(p: PointsSystem): string {
  const bonus = p.pointsShootoutWin - p.pointsDraw;
  if (!p.shootouts) return `Win ${p.pointsWin} · draw ${p.pointsDraw} · loss ${p.pointsLoss} · forfeit: ${p.pointsForfeitWin} to the winner, ${p.pointsForfeitLoss} to the forfeiting team`;
  return `Win ${p.pointsWin} · loss ${p.pointsLoss} · a drawn match decided by a shootout: winner ${p.pointsShootoutWin}${bonus > 0 ? ` (${p.pointsDraw} for the draw + ${bonus} shootout bonus)` : ""}, loser ${p.pointsShootoutLoss} · forfeit: ${p.pointsForfeitWin} to the winner, ${p.pointsForfeitLoss} to the forfeiting team`;
}

/** Fill any gaps with the standard system. */
export function withStandardPoints(raw: Partial<PointsSystem> | null | undefined): PointsSystem {
  return { ...STANDARD_POINTS, ...Object.fromEntries(Object.entries(raw ?? {}).filter(([k, v]) => k in STANDARD_POINTS && ((typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean"))) } as PointsSystem;
}
