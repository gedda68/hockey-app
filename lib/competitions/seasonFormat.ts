// lib/competitions/seasonFormat.ts
// How a season competition is laid out: how many times each team meets the others (which sets the number of rounds),
// and what happens after the regular season. null for either means "automatic": 8 or more teams meet twice and fewer
// meet three times; finals are the top 5 from 10 teams, otherwise the top 4. Pure.
import { z } from "zod";
import { roundRobinRoundCounts } from "@/lib/competitions/roundRobin";
import { PLACING_OPTIONS, SERIES_TEMPLATES, finalsPlanFor, legsForTeams, type FinalsFormat } from "@/lib/draw/finals";

export interface SeasonFormat { legs: number | null; finals: FinalsFormat | null }

export const SeasonFormatInput = z.object({
  legs: z.number().int().min(1).max(4).nullable(),
  finals: z.union([
    z.object({ style: z.literal("none") }),
    z.object({ style: z.literal("placings"), places: z.number().int().refine((n) => PLACING_OPTIONS.includes(n), "Choose 2, 4, 6 or 8 places") }),
    z.object({ style: z.literal("series"), template: z.enum(SERIES_TEMPLATES.map((t) => t.id) as [string, ...string[]]) }),
    z.null(),
  ]),
});

/** What is stored on the competition, tolerant of anything odd already there. */
export function readSeasonFormat(raw: unknown): SeasonFormat {
  const p = SeasonFormatInput.safeParse(raw);
  return p.success ? (p.data as SeasonFormat) : { legs: null, finals: null };
}

/** Times each team meets the others, and the rounds that makes (an odd number of teams has a bye each round). */
export function seasonLength(teamCount: number, legs: number | null): { legs: number; rounds: number } {
  const l = legs ?? legsForTeams(teamCount);
  const single = roundRobinRoundCounts(teamCount).roundsSingle;
  return { legs: l, rounds: single * l };
}

/** A sentence for the setup screens. */
export function describeSeasonFormat(teamCount: number, f: SeasonFormat): string {
  const { legs, rounds } = seasonLength(teamCount, f.legs);
  const times = legs === 1 ? "once" : legs === 2 ? "twice" : `${legs} times`;
  const plan = teamCount >= 2 ? finalsPlanFor(teamCount, f.finals) : null;
  const after = teamCount < 2 ? "finals as chosen below" : !plan ? "no finals" : f.finals?.style === "placings" ? `placing games for the top ${plan.qualifiers}` : `finals for the top ${plan.qualifiers}`;
  const size = teamCount >= 2 ? `${rounds} rounds${f.legs === null ? ", automatic" : ""}` : f.legs === null ? "automatic" : "rounds depend on the number of teams";
  return `Teams meet ${times} (${size}), then ${after}.`;
}

/** Can this finals format be played with this many teams? */
export function finalsProblem(teamCount: number, finals: FinalsFormat | null): string | null {
  if (!finals || finals.style === "none") return null;
  const need = finals.style === "placings" ? 2 : (SERIES_TEMPLATES.find((t) => t.id === finals.template)?.qualifiers ?? 2);
  return teamCount > 0 && teamCount < need ? `That needs at least ${need} teams and this competition has ${teamCount}.` : null;
}
