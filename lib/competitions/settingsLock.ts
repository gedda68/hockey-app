// Points and tie-break settings are chosen when a competition or tournament is created and are fixed once play starts.
type Doc = Record<string, unknown>;
const POINT_KEYS = ["pointsWin", "pointsDraw", "pointsLoss", "pointsForfeitWin", "pointsForfeitLoss", "pointsShootoutWin", "pointsShootoutLoss", "shootouts", "tieBreakers"];
const norm = (v: unknown) => JSON.stringify(v ?? null);

/** Did the points / ladder tie-breaks / drawn-final procedure change between these two sets of settings? */
export function rulesChanged(a: { ladderRules?: Doc | null; knockoutTieBreak?: unknown }, b: { ladderRules?: Doc | null; knockoutTieBreak?: unknown }): boolean {
  const pick = (r?: Doc | null) => Object.fromEntries(POINT_KEYS.map((k) => [k, k === "shootouts" ? Boolean(r?.[k]) : r?.[k] ?? null]));
  return norm(pick(a.ladderRules)) !== norm(pick(b.ladderRules)) || norm(a.knockoutTieBreak ?? []) !== norm(b.knockoutTieBreak ?? []);
}
