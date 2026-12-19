// lib/fantasy/rules.ts — the tipping game's rules. Pure, so scoring is the same wherever it runs and is easy to test.

export type Pick = "home" | "draw" | "away";
export interface LeagueRules { pointsWinner: number; pointsExactScore: number; lockMinutes: number }
export const DEFAULT_RULES: LeagueRules = { pointsWinner: 3, pointsExactScore: 2, lockMinutes: 0 };

const clampInt = (v: unknown, min: number, max: number, dflt: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};

/** Rules from an association's form, kept within sensible limits. */
export function cleanRules(v: unknown): LeagueRules {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    pointsWinner: clampInt(o.pointsWinner, 0, 20, DEFAULT_RULES.pointsWinner),
    pointsExactScore: clampInt(o.pointsExactScore, 0, 20, DEFAULT_RULES.pointsExactScore),
    lockMinutes: clampInt(o.lockMinutes, 0, 24 * 60, DEFAULT_RULES.lockMinutes),
  };
}

export const resultPick = (home: number, away: number): Pick => (home > away ? "home" : home < away ? "away" : "draw");

export interface TipIn { pick: Pick; homeScore?: number | null; awayScore?: number | null }

/** A tip as sent by a fan, checked. Scores are optional but must come as a pair. */
export function cleanTip(v: unknown): { ok: true; value: TipIn } | { ok: false; error: string } {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (o.pick !== "home" && o.pick !== "draw" && o.pick !== "away") return { ok: false, error: "Pick home, draw or away." };
  const hasH = o.homeScore !== undefined && o.homeScore !== null && o.homeScore !== "";
  const hasA = o.awayScore !== undefined && o.awayScore !== null && o.awayScore !== "";
  if (hasH !== hasA) return { ok: false, error: "Give both scores, or neither." };
  if (!hasH) return { ok: true, value: { pick: o.pick, homeScore: null, awayScore: null } };
  const h = Number(o.homeScore), a = Number(o.awayScore);
  if (![h, a].every((n) => Number.isInteger(n) && n >= 0 && n <= 30)) return { ok: false, error: "Scores are whole numbers from 0 to 30." };
  if (resultPick(h, a) !== o.pick) return { ok: false, error: "Your scores don't match your pick." };
  return { ok: true, value: { pick: o.pick, homeScore: h, awayScore: a } };
}

export interface ScoreOut { points: number; correct: boolean; exact: boolean }

/** Points for one tip once the result is in. */
export function scoreTip(tip: TipIn, result: { homeScore: number; awayScore: number }, rules: LeagueRules): ScoreOut {
  const correct = tip.pick === resultPick(result.homeScore, result.awayScore);
  const exact = correct && tip.homeScore != null && tip.awayScore != null && tip.homeScore === result.homeScore && tip.awayScore === result.awayScore;
  return { points: (correct ? rules.pointsWinner : 0) + (exact ? rules.pointsExactScore : 0), correct, exact };
}

/** Tips close this many minutes before the start (at the start when it is 0). A game with no start time is not open. */
export function tipsLocked(startsAt: string | null | undefined, rules: LeagueRules, now: Date): boolean {
  const t = startsAt ? Date.parse(startsAt) : NaN;
  if (!Number.isFinite(t)) return true;
  return now.getTime() >= t - rules.lockMinutes * 60_000;
}

export interface FixtureLike { status?: string; resultStatus?: string; result?: { homeScore?: number | null; awayScore?: number | null; resultType?: string | null } | null }

/** The final score when the game is finished and counts: not a forfeit, an abandoned game or an unapproved result. */
export function finalScore(f: FixtureLike): { homeScore: number; awayScore: number } | null {
  const r = f.result;
  if (!r || (f.status !== "completed" && f.resultStatus !== "approved")) return null;
  if (r.resultType === "forfeit" || r.resultType === "abandoned") return null;
  if (typeof r.homeScore !== "number" || typeof r.awayScore !== "number") return null;
  return { homeScore: r.homeScore, awayScore: r.awayScore };
}

export interface LeagueSponsor { name: string; logoUrl?: string; url?: string }
const httpsUrl = (v: unknown): string | undefined => {
  try { const u = new URL(String(v ?? "").trim()); return u.protocol === "https:" && u.username === "" && u.password === "" ? u.toString() : undefined; } catch { return undefined; }
};
/** Up to three sponsors a league can show. Names are plain text; logo and link must be https. */
export function cleanSponsors(v: unknown): LeagueSponsor[] {
  if (!Array.isArray(v)) return [];
  const out: LeagueSponsor[] = [];
  for (const raw of v) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const name = String(r.name ?? "").replace(/[<>]/g, "").trim().slice(0, 60);
    if (!name) continue;
    const logoUrl = httpsUrl(r.logoUrl), url = httpsUrl(r.url);
    out.push({ name, ...(logoUrl ? { logoUrl } : {}), ...(url ? { url } : {}) });
    if (out.length === 3) break;
  }
  return out;
}
