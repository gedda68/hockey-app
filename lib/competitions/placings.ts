// lib/competitions/placings.ts — placing games (3rd v 4th, 5th v 6th …) and the positions they give.
// A winner takes the higher position, the loser the next. A placing game declared a draw (time, light, other constraints)
// gives both teams the higher position and the next position after them is skipped: 3 v 4 drawn → both 3rd, next is 5th.
type Doc = Record<string, unknown>;

const PLACE_RE = /(\d{1,3})\s*(?:st|nd|rd|th)\b|\bplace\s*(\d{1,3})\b|\bplacing\s*(\d{1,3})\b/i;

const labelOf = (f: Doc): string => {
  const fin = (f.finals ?? {}) as Doc;
  return [f.knockoutRoundLabel, f.roundLabel, f.bracketTag, fin.name].filter((x) => typeof x === "string").join(" | ");
};

/** The higher of the two positions a placing game decides (3 for a 3rd v 4th game), or null when it isn't a placing game. */
export function placingPosition(f: Doc): number | null {
  const explicit = f.placingFor ?? (f.finals as Doc | undefined)?.placingFor;
  if (typeof explicit === "number" && Number.isInteger(explicit) && explicit >= 1) return explicit;
  if ((f.finals as Doc | undefined)?.grandFinal === true) return null;
  const l = labelOf(f);
  // Cross-pool games name the place within each pool, not the overall position: only an explicit placingFor counts.
  if (/cross[- ]pool/i.test(l)) return null;
  if (/final\b/i.test(l) && !/(3rd|bronze|place|placing|play-?off)/i.test(l)) return null;
  const m = PLACE_RE.exec(l);
  const n = m ? Number(m[1] ?? m[2] ?? m[3]) : /bronze|3rd/i.test(l) ? 3 : null;
  return n && n > 1 ? n : null;
}
export const isPlacingGame = (f: Doc): boolean => placingPosition(f) !== null;

export interface PlacingResult { fixtureId?: string; position: number; home: string; away: string; winner: "home" | "away" | null }

/** Positions each team takes from finished placing games; a declared draw gives both the higher position. */
export function placingsFromResults(games: PlacingResult[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const g of games) {
    if (g.winner === null) { out[g.home] = g.position; out[g.away] = g.position; }
    else { out[g.winner === "home" ? g.home : g.away] = g.position; out[g.winner === "home" ? g.away : g.home] = g.position + 1; }
  }
  return out;
}

/** The position a game's loser takes when a draw ties two teams (the position after the shared one is skipped). */
export const nextPositionAfterTie = (position: number, tied = 2) => position + tied;
