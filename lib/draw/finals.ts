// lib/draw/finals.ts — finals brackets, played weekly and ending on the grand final date.
//
//  10 or more teams (top five): week 1 pos 2 v 3 and pos 4 v 5 (pos 1 has the bye); week 2 pos 1 v winner of game 1,
//  and loser of game 1 v winner of game 2; week 3 loser of game 3 v winner of game 4 (the winner of game 3 is through);
//  week 4 grand final.
//  9 or fewer (top four): week 1 pos 1 v 2 and pos 3 v 4; week 2 loser of game 1 v winner of game 2 (the winner of
//  game 1 is through); week 3 grand final.
import { addDays } from "@/lib/draw/time";
import type { DrawPitch } from "@/lib/draw/generate";
import { slotGrid } from "@/lib/draw/time";

export type Slot = { kind: "pos"; pos: number } | { kind: "winner"; game: number } | { kind: "loser"; game: number } | { kind: "through"; game: number };
export interface FinalsGame { game: number; week: number; name: string; home: Slot; away: Slot; grandFinal: boolean }
export interface FinalsPlan { weeks: number; qualifiers: number; games: FinalsGame[]; byes: { week: number; pos: number }[] }

/** Season length rule: 8 or more teams play each other twice, 7 or fewer three times. */
export const legsForTeams = (teamCount: number) => (teamCount >= 8 ? 2 : 3);

/** Finals series on offer. Each is a fixed bracket; the winner and loser of a game feed later games. */
export type SeriesTemplate = "top2" | "top3" | "top4_semis" | "top4_page" | "top5" | "top6";
export type FinalsFormat =
  | { style: "none" }
  | { style: "placings"; places: number }
  | { style: "series"; template: SeriesTemplate };

export const SERIES_TEMPLATES: { id: SeriesTemplate; label: string; qualifiers: number; weeks: number; blurb: string }[] = [
  { id: "top2", label: "Top 2: grand final", qualifiers: 2, weeks: 1, blurb: "1st plays 2nd in the grand final." },
  { id: "top3", label: "Top 3", qualifiers: 3, weeks: 2, blurb: "2nd plays 3rd; the winner plays 1st in the grand final." },
  { id: "top4_semis", label: "Top 4: semi-finals", qualifiers: 4, weeks: 2, blurb: "1st v 4th and 2nd v 3rd, then the grand final." },
  { id: "top4_page", label: "Top 4: page playoff", qualifiers: 4, weeks: 3, blurb: "1st v 2nd and 3rd v 4th; the first winner goes straight through, the others get a second chance." },
  { id: "top5", label: "Top 5", qualifiers: 5, weeks: 4, blurb: "4th v 5th and 2nd v 3rd in week 1 (1st has the bye), then second chances, then the grand final." },
  { id: "top6", label: "Top 6", qualifiers: 6, weeks: 3, blurb: "3rd v 6th and 4th v 5th in week 1 (1st and 2nd have the bye); 1st and 2nd then play the winners; grand final in week 3." },
];

/** Placing games only: 1st v 2nd (the grand final), 3rd v 4th, 5th v 6th and so on, all on the one day. */
export const PLACING_OPTIONS = [2, 4, 6, 8];

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

/** What happens at the end of the regular season when nothing has been chosen: top 5 from 10 teams, otherwise top 4. */
export function automaticFinals(teamCount: number): FinalsFormat {
  return { style: "series", template: teamCount >= 10 ? "top5" : "top4_page" };
}

/** The finals games for a format and team count; null when there are no finals. */
export function finalsPlanFor(teamCount: number, finals: FinalsFormat | null | undefined): FinalsPlan | null {
  const f = finals ?? automaticFinals(teamCount);
  const pos = (p: number): Slot => ({ kind: "pos", pos: p }), win = (g: number): Slot => ({ kind: "winner", game: g }), lose = (g: number): Slot => ({ kind: "loser", game: g });
  const g = (game: number, week: number, name: string, home: Slot, away: Slot, grandFinal = false): FinalsGame => ({ game, week, name, home, away, grandFinal });
  if (f.style === "none") return null;
  if (f.style === "placings") {
    const places = Math.min(f.places - (f.places % 2), teamCount - (teamCount % 2));
    if (places < 2) return null;
    const games: FinalsGame[] = [];
    for (let i = 0; i < places / 2; i++) games.push(g(i + 1, 1, i === 0 ? "Grand Final" : `${ordinal(2 * i + 1)} and ${ordinal(2 * i + 2)} place`, pos(2 * i + 1), pos(2 * i + 2), i === 0));
    return { weeks: 1, qualifiers: places, games, byes: [] };
  }
  switch (f.template) {
    case "top2": return { weeks: 1, qualifiers: 2, byes: [], games: [g(1, 1, "Grand Final", pos(1), pos(2), true)] };
    case "top3": return { weeks: 2, qualifiers: 3, byes: [{ week: 1, pos: 1 }], games: [g(1, 1, "Semi Final", pos(2), pos(3)), g(2, 2, "Grand Final", pos(1), win(1), true)] };
    case "top4_semis": return { weeks: 2, qualifiers: 4, byes: [], games: [g(1, 1, "Semi Final 1", pos(1), pos(4)), g(2, 1, "Semi Final 2", pos(2), pos(3)), g(3, 2, "Grand Final", win(1), win(2), true)] };
    case "top4_page": return {
      weeks: 3, qualifiers: 4, byes: [],
      games: [g(1, 1, "Week 1 Game 1", pos(1), pos(2)), g(2, 1, "Week 1 Game 2", pos(3), pos(4)), g(3, 2, "Week 2 Game 3", lose(1), win(2)), g(4, 3, "Grand Final", win(1), win(3), true)],
    };
    case "top5": return {
      weeks: 4, qualifiers: 5, byes: [{ week: 1, pos: 1 }],
      games: [g(1, 1, "Week 1 Game 1", pos(2), pos(3)), g(2, 1, "Week 1 Game 2", pos(4), pos(5)), g(3, 2, "Week 2 Game 3", pos(1), win(1)), g(4, 2, "Week 2 Game 4", lose(1), win(2)),
        g(5, 3, "Week 3 Game 5", lose(3), win(4)), g(6, 4, "Grand Final", win(3), win(5), true)],
    };
    case "top6": return {
      weeks: 3, qualifiers: 6, byes: [{ week: 1, pos: 1 }, { week: 1, pos: 2 }],
      games: [g(1, 1, "Elimination Final 1", pos(3), pos(6)), g(2, 1, "Elimination Final 2", pos(4), pos(5)), g(3, 2, "Semi Final 1", pos(1), win(2)), g(4, 2, "Semi Final 2", pos(2), win(1)), g(5, 3, "Grand Final", win(3), win(4), true)],
    };
  }
}

/** How many ladder places play finals. */
export function finalsQualifiers(teamCount: number, finals: FinalsFormat | null | undefined): number {
  return finalsPlanFor(teamCount, finals)?.qualifiers ?? 0;
}

/** Kept for existing callers: the automatic plan (top 5 from 10 teams, otherwise top 4). */
export function finalsPlan(teamCount: number, finals?: FinalsFormat | null): FinalsPlan {
  return finalsPlanFor(teamCount, finals ?? null) ?? { weeks: 0, qualifiers: 0, games: [], byes: [] };
}

export function slotText(s: Slot): string {
  return s.kind === "pos" ? `Position ${s.pos}` : s.kind === "winner" ? `Winner of game ${s.game}` : s.kind === "loser" ? `Loser of game ${s.game}` : `Through from game ${s.game}`;
}

/** The date of each finals week: the last is the grand final date, the others the weeks before it. */
export const finalsWeekDate = (plan: FinalsPlan, grandFinalDate: string, week: number) => addDays(grandFinalDate, -7 * (plan.weeks - week));

/** Who fills a slot, once the ladder and earlier results are known (null while it can't be told yet). */
export function resolveSlot(s: Slot, ladder: string[], results: Record<number, { winner: string; loser: string } | undefined>): string | null {
  if (s.kind === "pos") return ladder[s.pos - 1] ?? null;
  const r = results[s.game];
  if (!r) return null;
  return s.kind === "loser" ? r.loser : r.winner;
}

export interface PlacedFinal { divisionId: string; game: FinalsGame; date: string; start: string; end: string; pitchId: string; venueId: string; venueName: string }
/**
 * Puts every division's finals on the pitches given: each date's games fill the time slots in order, across the pitches,
 * so the games of one week of one division kick off together.
 */
export function placeFinals(
  divisions: { id: string; teamCount: number; grandFinalDate: string; startTime: string; endTime: string; finals?: FinalsFormat | null }[],
  o: { pitches: DrawPitch[]; matchMinutes: number; gapMinutes: number; offset?: string },
): { placed: PlacedFinal[]; unplaced: { divisionId: string; game: number; date: string }[] } {
  const off = o.offset ?? "+10:00";
  const byDate = new Map<string, { divisionId: string; game: FinalsGame; startTime: string; endTime: string }[]>();
  for (const d of divisions) {
    const plan = finalsPlan(d.teamCount, d.finals);
    for (const game of plan.games) {
      const date = finalsWeekDate(plan, d.grandFinalDate, game.week);
      (byDate.get(date) ?? byDate.set(date, []).get(date)!).push({ divisionId: d.id, game, startTime: d.startTime, endTime: d.endTime });
    }
  }
  const placed: PlacedFinal[] = [], unplaced: { divisionId: string; game: number; date: string }[] = [];
  for (const [date, items] of [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    items.sort((a, b) => a.divisionId.localeCompare(b.divisionId) || a.game.game - b.game.game);
    const used = new Set<string>();
    for (const it of items) {
      const times = slotGrid(it.startTime, it.endTime, o.matchMinutes, o.gapMinutes);
      let done = false;
      for (const t of times) {
        const p = o.pitches.find((pp) => !used.has(`${pp.pitchId}|${t}`));
        if (!p) continue;
        used.add(`${p.pitchId}|${t}`);
        const start = new Date(`${date}T${t}:00${off}`).getTime();
        placed.push({ divisionId: it.divisionId, game: it.game, date, start: new Date(start).toISOString(), end: new Date(start + o.matchMinutes * 60_000).toISOString(), pitchId: p.pitchId, venueId: p.venueId, venueName: p.venueName });
        done = true; break;
      }
      if (!done) unplaced.push({ divisionId: it.divisionId, game: it.game.game, date });
    }
  }
  return { placed, unplaced };
}
