// lib/competitions/finalsDecision.ts — every final (cross-over, quarter-final, semi-final, preliminary, qualifying, grand
// final or any other) must have a winner. A drawn final goes to the competition's tie-break procedure; when that ends in a
// shootout, the first round is the set number of shooters each (5 field, 3 indoor, or as set) and, if still level,
// sudden death one for one until a pair separates the teams.
import { shootersPerSide } from "./shootoutRules";
import { validKnockoutTieBreak } from "./tieBreaks";

type Doc = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : null);

/** A season finals game (matchLevel "finals") or any knockout game of a representative tournament. */
export function isFinalsFixture(f: Doc): boolean {
  return (typeof f.matchLevel === "string" && /^finals?$/i.test(f.matchLevel.trim())) || f.phase === "knockout";
}

/** Shooters a side in a shootout: from the competition's configured shootout stage, else 5 (field) / 3 (indoor). */
export function takersFor(knockoutTieBreak: unknown, discipline?: string | null): number {
  const v = validKnockoutTieBreak(knockoutTieBreak);
  const so = v.ok ? v.value.find((s) => s.type === "shootout") : undefined;
  return so && so.type === "shootout" ? so.takers : shootersPerSide(discipline);
}

/** True when a played (non-forfeit) final is level and has no shootout winner yet. */
export function drawnFinalNeedsWinner(result: Doc | null | undefined): boolean {
  if (!result) return false;
  const type = String(result.resultType ?? "normal");
  if (type !== "normal") return false;
  const h = num(result.homeScore), a = num(result.awayScore);
  if (h === null || a === null || h !== a) return false;
  const sh = num(result.shootoutHomeScore), sa = num(result.shootoutAwayScore);
  return !(sh !== null && sa !== null && sh !== sa);
}

export interface ShootoutRounds {
  /** Goals scored in the first round, out of `takers` shots each. */
  first: { home: number; away: number };
  /** Sudden death, one shooter each per pair, in order. */
  suddenDeath: { home: boolean; away: boolean }[];
}

export function validShootoutRounds(raw: unknown, takers: number): { ok: true; home: number; away: number; winner: "home" | "away"; rounds: ShootoutRounds } | { ok: false; error: string } {
  const o = (raw ?? {}) as Doc;
  const f = (o.first ?? {}) as Doc;
  const fh = num(f.home), fa = num(f.away);
  if (fh === null || fa === null || fh < 0 || fa < 0 || fh > takers || fa > takers) return { ok: false, error: `Enter the goals each team scored from its ${takers} shots.` };
  const sdRaw = Array.isArray(o.suddenDeath) ? (o.suddenDeath as Doc[]) : [];
  if (sdRaw.length > 50) return { ok: false, error: "Too many sudden-death rounds." };
  const sd = sdRaw.map((p) => ({ home: p.home === true, away: p.away === true }));
  let home = fh, away = fa;
  if (fh !== fa) {
    if (sd.length) return { ok: false, error: "The shootout was already decided after the first round; remove the sudden-death rounds." };
    return { ok: true, home, away, winner: fh > fa ? "home" : "away", rounds: { first: { home: fh, away: fa }, suddenDeath: [] } };
  }
  if (!sd.length) return { ok: false, error: `Level after ${takers} each: sudden death, one for one, until a pair separates the teams.` };
  for (let i = 0; i < sd.length; i++) {
    const p = sd[i];
    home += p.home ? 1 : 0; away += p.away ? 1 : 0;
    const last = i === sd.length - 1;
    if (p.home === p.away) { if (last) return { ok: false, error: "Sudden death continues until one team scores and the other doesn't." }; continue; }
    if (!last) return { ok: false, error: "The shootout ended at the first sudden-death round where one team scored and the other didn't; remove the later rounds." };
    return { ok: true, home, away, winner: p.home ? "home" : "away", rounds: { first: { home: fh, away: fa }, suddenDeath: sd } };
  }
  return { ok: false, error: "Sudden death continues until one team scores and the other doesn't." };
}

export const DRAWN_FINAL_MESSAGE = "A drawn final needs a winner. Record the extra time or shootout: after the first round, sudden death goes one for one until a team wins.";
