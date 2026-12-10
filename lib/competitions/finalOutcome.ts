// lib/competitions/finalOutcome.ts — how a final was settled, recorded period by period.
//
//  Full time level → the competition's tie-break stages in order:
//   • Extra time: two halves of the set minutes. The leader after the second half wins. With golden goal, the first goal in
//     either half ends the match.
//   • Reduced-player extra time: periods of the set minutes with the same number of players taken off each team every period
//     (11 → 9 → 7 → 5 → 3). A team that leads at the end of a period wins; the last period (3 v 3) is sudden death and is
//     repeated until a goal is scored.
//   • Shootout: the set number of shooters each, then sudden death one for one (see finalsDecision).
//  A placing game (for example 3rd v 4th) can instead be declared a draw: both teams take the higher position.
// Pure: no database.
import { validShootoutRounds, type ShootoutRounds } from "./finalsDecision";
import { validKnockoutTieBreak, type KnockoutStage } from "./tieBreaks";

export type DecidedBy = "regulation" | "extra_time" | "golden_goal" | "reduced_extra_time" | "shootout" | "stroke_shootout" | "declared_draw";
export const DECIDED_BY_LABEL: Record<DecidedBy, string> = {
  regulation: "Full time", extra_time: "Extra time", golden_goal: "Golden goal", reduced_extra_time: "Reduced-player extra time",
  shootout: "Penalty shootout", stroke_shootout: "Penalty stroke shootout", declared_draw: "Declared a draw",
};

export interface PeriodSpec { stage: "extra_time" | "golden_goal" | "reduced_extra_time"; label: string; minutes: number; /** Players a side on the field (reduced extra time). */ players: number | null; /** First goal ends the match. */ sudden: boolean; /** The last half of an extra-time stage: the match is decided after it. */ endsStage: boolean }
export interface RecordedPeriod extends PeriodSpec { homeGoals: number; awayGoals: number }

/** The periods the competition's tie-break stages call for, in order (a sudden-death period can repeat). */
export function plannedPeriods(stages: KnockoutStage[] | null | undefined): PeriodSpec[] {
  const out: PeriodSpec[] = [];
  for (const s of stages ?? []) {
    if (s.type === "extra_time") {
      for (const h of [1, 2]) out.push({ stage: s.goldenGoal ? "golden_goal" : "extra_time", label: `Extra time${s.goldenGoal ? " (golden goal)" : ""}, ${h === 1 ? "1st" : "2nd"} half`, minutes: s.minutesEachWay, players: null, sudden: s.goldenGoal, endsStage: h === 2 });
    } else if (s.type === "reduced_extra_time") {
      for (let n = s.startPlayers - s.removePerPeriod, i = 1; n > s.finalPlayers; n -= s.removePerPeriod, i++) out.push({ stage: "reduced_extra_time", label: `Extra time period ${i}: ${n} v ${n}`, minutes: s.periodMinutes, players: n, sudden: false, endsStage: false });
      out.push({ stage: "reduced_extra_time", label: `Sudden death: ${s.finalPlayers} v ${s.finalPlayers}`, minutes: s.periodMinutes, players: s.finalPlayers, sudden: true, endsStage: true });
    }
  }
  return out;
}

export const shootoutStage = (stages: KnockoutStage[] | null | undefined) => (stages ?? []).find((s) => s.type === "shootout") as Extract<KnockoutStage, { type: "shootout" }> | undefined;

const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 30 ? v : null);

export interface PeriodRun { ok: true; periods: RecordedPeriod[]; home: number; away: number; decided: "home" | "away" | null; decidedBy: DecidedBy | null; next: PeriodSpec | null } 

/** Walk the recorded periods against the plan: who leads, whether the match is over, and what comes next. */
export function runPeriods(stages: KnockoutStage[] | null | undefined, regulation: { home: number; away: number }, raw: { home: unknown; away: unknown }[]): PeriodRun | { ok: false; error: string } {
  const plan = plannedPeriods(stages);
  let home = regulation.home, away = regulation.away;
  const periods: RecordedPeriod[] = [];
  let decided: "home" | "away" | null = null, decidedBy: DecidedBy | null = null;
  for (let i = 0; i < raw.length; i++) {
    if (decided) return { ok: false, error: "The match was already decided before the last period you entered; remove it." };
    const last = plan[plan.length - 1];
    const spec = plan[i] ?? (last?.sudden ? last : undefined);
    if (!spec) return { ok: false, error: plan.length ? "There are no more extra-time periods in this competition's procedure." : "This competition has no extra time set up." };
    const hg = int(raw[i].home), ag = int(raw[i].away);
    if (hg === null || ag === null) return { ok: false, error: `Enter the goals for each team in ${spec.label}.` };
    if (spec.sudden && hg + ag > 1) return { ok: false, error: `${spec.label} is sudden death: the first goal ends the match.` };
    home += hg; away += ag;
    periods.push({ ...spec, homeGoals: hg, awayGoals: ag });
    const ahead = home === away ? null : home > away ? "home" : "away";
    if (spec.sudden) { if (hg + ag === 1) { decided = ahead; decidedBy = spec.stage === "golden_goal" ? "golden_goal" : spec.stage; } }
    else if (ahead && (spec.stage === "reduced_extra_time" || spec.endsStage)) { decided = ahead; decidedBy = spec.stage; }
  }
  const nextIdx = periods.length;
  const lastSpec = plan[plan.length - 1];
  const next = decided ? null : plan[nextIdx] ?? (lastSpec?.sudden ? lastSpec : null);
  return { ok: true, periods, home, away, decided, decidedBy, next };
}

export interface FinalDecision {
  decidedBy: DecidedBy;
  /** Score at full time. */
  regulation: { home: number; away: number };
  periods: RecordedPeriod[];
  shootout?: ShootoutRounds & { takers: number; home: number; away: number };
  declaredDraw?: { reason: string };
  /** Who won; null for a declared draw. */
  winner: "home" | "away" | null;
}
export type Settled = { ok: true; scores: { home: number; away: number }; shootout: { home: number; away: number } | null; decision: FinalDecision | null; needs: "winner" | null } | { ok: false; error: string };

export interface SettleInput {
  stages: KnockoutStage[] | null | undefined;
  regulation: { home: number; away: number };
  periods?: { home: unknown; away: unknown }[];
  shootoutRounds?: unknown;
  takers: number;
  /** Declare a placing game drawn; only for a game that decides a placing. */
  declareDraw?: { reason?: unknown } | null;
  isPlacingGame: boolean;
}

/** Work out the result of a final from full time, the extra-time periods, any shootout, or a declared draw. */
export function settleFinal(i: SettleInput): Settled {
  const stages = validKnockoutTieBreak(i.stages ?? []).ok ? (i.stages ?? []) : [];
  const reg = i.regulation;
  const periodsIn = i.periods ?? [];
  if (reg.home !== reg.away) {
    if (periodsIn.length || i.shootoutRounds || i.declareDraw) return { ok: false, error: "The match was not level at full time, so there is no extra time, shootout or declared draw." };
    return { ok: true, scores: reg, shootout: null, needs: null, decision: { decidedBy: "regulation", regulation: reg, periods: [], winner: reg.home > reg.away ? "home" : "away" } };
  }
  const run = runPeriods(stages, reg, periodsIn);
  if (!run.ok) return run;
  const base = { regulation: reg, periods: run.periods };
  const scores = { home: run.home, away: run.away };
  if (run.decided) {
    if (i.shootoutRounds || i.declareDraw) return { ok: false, error: "The match was decided in extra time, so there is no shootout or declared draw." };
    return { ok: true, scores, shootout: null, needs: null, decision: { ...base, decidedBy: run.decidedBy!, winner: run.decided } };
  }
  if (i.declareDraw) {
    if (!i.isPlacingGame) return { ok: false, error: "Only a placing game can be declared a draw. A game that decides who goes through needs a winner." };
    const reason = String((i.declareDraw as { reason?: unknown }).reason ?? "").trim();
    if (reason.length < 3) return { ok: false, error: "Give the reason for declaring the draw (for example time constraints)." };
    if (i.shootoutRounds) return { ok: false, error: "Declare a draw or play a shootout, not both." };
    return { ok: true, scores, shootout: null, needs: null, decision: { ...base, decidedBy: "declared_draw", declaredDraw: { reason: reason.slice(0, 300) }, winner: null } };
  }
  if (i.shootoutRounds) {
    // The extra time has to have been played out first.
    if (run.next && !run.next.sudden && stages.some((s) => s.type !== "shootout")) return { ok: false, error: `Record ${run.next.label} before the shootout.` };
    const so = validShootoutRounds(i.shootoutRounds, i.takers);
    if (!so.ok) return so;
    const kind = shootoutStage(stages)?.kind === "stroke_shootout" ? "stroke_shootout" : "shootout";
    return { ok: true, scores, shootout: { home: so.home, away: so.away }, needs: null, decision: { ...base, decidedBy: kind, winner: so.winner, shootout: { ...so.rounds, takers: i.takers, home: so.home, away: so.away } } };
  }
  return { ok: true, scores, shootout: null, needs: "winner", decision: null };
}
