// lib/competitions/promotionRelegation.ts
// Promotion and relegation is optional and off unless a competition switches it on. When it is on, a competition with two or
// more divisions says how many teams go up and how many go down each season. The ladder marks those places, and the season
// rollover starts from the same numbers. Pure: no database.
import { z } from "zod";
import { planTierMoves, type RolloverOption } from "@/lib/season/rollover";

export interface PromotionRelegation { enabled: boolean; promote: number; relegate: number }
export const PR_OFF: PromotionRelegation = { enabled: false, promote: 1, relegate: 1 };
export const PR_MAX = 10;

export const PromotionRelegationInput = z.object({
  enabled: z.boolean(),
  promote: z.number().int().min(0).max(PR_MAX),
  relegate: z.number().int().min(0).max(PR_MAX),
});

/** What is stored on the competition; anything odd means off. */
export function readPromotionRelegation(raw: unknown): PromotionRelegation {
  const p = PromotionRelegationInput.safeParse(raw);
  return p.success ? p.data : PR_OFF;
}

/** The rollover's starting choice for a competition: its own setting when on, otherwise divisions stay as they are. */
export function rolloverOptionFor(cfg: PromotionRelegation): RolloverOption {
  return cfg.enabled ? { mode: "tiers", promote: cfg.promote, relegate: cfg.relegate } : { mode: "same", promote: cfg.promote, relegate: cfg.relegate };
}

export type Zone = "promotion" | "relegation";

/**
 * The teams in a promotion or relegation place right now. Empty unless switched on and there are two or more divisions.
 * `ladder` lists team ids best first; `divisionOf` says which division each played in.
 */
export function zonesFor(cfg: PromotionRelegation, divisionIds: string[], ladder: string[], divisionOf: Record<string, string | null | undefined>): Map<string, Zone> {
  const out = new Map<string, Zone>();
  if (!cfg.enabled || divisionIds.length < 2) return out;
  for (const m of planTierMoves(divisionIds, ladder, divisionOf, cfg.promote, cfg.relegate)) {
    if (m.outcome === "promoted") out.set(m.teamId, "promotion");
    else if (m.outcome === "relegated") out.set(m.teamId, "relegation");
  }
  return out;
}

/** One line for the settings and ladder: "Top 2 of each division go up, bottom 1 go down." */
export function describePromotionRelegation(cfg: PromotionRelegation): string {
  if (!cfg.enabled) return "Off: divisions stay as they are each season.";
  const bits: string[] = [];
  if (cfg.promote > 0) bits.push(`the top ${cfg.promote} of each division (except the top one) go up`);
  if (cfg.relegate > 0) bits.push(`the bottom ${cfg.relegate} of each division (except the lowest) go down`);
  return bits.length ? `${bits.join(" and ")}.`.replace(/^./, (c) => c.toUpperCase()) : "On, but no places go up or down.";
}
