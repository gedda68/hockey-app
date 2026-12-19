// lib/fantasy/squadRules.ts — the player squad game: scoring, prices and squad checks. Pure: no database in here.
// A fan picks 11 players within a salary cap. Each game a player takes part in scores points from the match events.

export const SQUAD_SIZE = 11;
export const DEFAULT_CAP = 100;

export interface SquadScoring {
  fieldGoal: number; penaltyCornerGoal: number; penaltyStrokeGoal: number; shootoutGoal: number;
  bestFirst: number; bestSecond: number; bestThird: number;
  cleanSheet: number; green: number; yellow: number; red: number;
}
export const DEFAULT_SCORING: SquadScoring = {
  fieldGoal: 2, penaltyCornerGoal: 1, penaltyStrokeGoal: 1, shootoutGoal: 1,
  bestFirst: 3, bestSecond: 2, bestThird: 1,
  cleanSheet: 3, green: -1, yellow: -2, red: -5,
};

export interface EventLike { kind?: unknown; memberId?: unknown; teamId?: unknown; origin?: unknown }

/** Points one player earned from the events of one game (goals and cards; assists and saves don't score). */
export function eventPoints(events: EventLike[], memberId: string, s: SquadScoring = DEFAULT_SCORING): number {
  let pts = 0;
  for (const e of events) {
    if (e.memberId !== memberId) continue;
    switch (e.kind) {
      case "goal": pts += e.origin === "penalty_corner" ? s.penaltyCornerGoal : s.fieldGoal; break;
      case "penalty_stroke_goal": pts += s.penaltyStrokeGoal; break;
      case "shootout_goal": pts += s.shootoutGoal; break;
      case "green_card": pts += s.green; break;
      case "yellow_card": pts += s.yellow; break;
      case "red_card": pts += s.red; break;
      default: break; // bonus goals, misses, saves, corners, circle entries: no points
    }
  }
  return pts;
}

/** Goals a team conceded: the other side's goals, penalty strokes and bonus goals (shootout goals don't count). */
export function goalsConceded(events: EventLike[], teamId: string): number {
  return events.filter((e) => (e.kind === "goal" || e.kind === "penalty_stroke_goal" || e.kind === "bonus_goal") && e.teamId !== teamId).length;
}

export interface PlayerGame { memberId: string; teamId: string; isGoalkeeper: boolean; didNotPlay: boolean }

/** 3-2-1 for the best on ground, from a closed vote tally ordered by points. Players level on points share the higher award. */
export function bestOnGroundPoints(tally: { memberId: string; points: number }[], s: SquadScoring = DEFAULT_SCORING): Map<string, number> {
  const out = new Map<string, number>();
  const sorted = [...tally].filter((t) => t.points > 0).sort((a, b) => b.points - a.points);
  const awards = [s.bestFirst, s.bestSecond, s.bestThird];
  let place = 0;
  sorted.forEach((t, i) => {
    if (i > 0 && t.points < sorted[i - 1].points) place = i;
    if (place < 3) out.set(t.memberId, awards[place]);
  });
  return out;
}

/** One player's points for one finished game. A player named but who never played scores nothing. */
export function gamePoints(o: { player: PlayerGame; events: EventLike[]; best: Map<string, number>; s?: SquadScoring }): number {
  const s = o.s ?? DEFAULT_SCORING;
  if (o.player.didNotPlay) return 0;
  let pts = eventPoints(o.events, o.player.memberId, s) + (o.best.get(o.player.memberId) ?? 0);
  if (o.player.isGoalkeeper && goalsConceded(o.events, o.player.teamId) === 0) pts += s.cleanSheet;
  return pts;
}

/** Salary from form: new players cost 7; otherwise 5 plus 1.5 per point a game, kept between 4 and 15. */
export function playerPrice(totalPoints: number, games: number): number {
  if (games <= 0) return 7;
  return Math.min(15, Math.max(4, Math.round(5 + (totalPoints / games) * 1.5)));
}

export type Position = "goalkeeper" | "defender" | "midfielder" | "forward";
export const POSITIONS: Position[] = ["goalkeeper", "defender", "midfielder", "forward"];
export const POSITION_LABEL: Record<Position, string> = { goalkeeper: "Goalkeeper", defender: "Defenders", midfielder: "Midfielders", forward: "Strikers" };
/** The squad shape: 1 goalkeeper, 3 defenders, 4 midfielders and 3 strikers. */
export const FORMATION: Record<Position, number> = { goalkeeper: 1, defender: 3, midfielder: 4, forward: 3 };

/** A free-text position ("Goalkeeper", "Defence", "Midfield", "Forward", "Striker"...) as one of the four lines, or null when unknown. */
export function positionOf(raw: unknown): Position | null {
  const t = String(raw ?? "").toLowerCase();
  if (/goal|keeper|\bgk\b/.test(t)) return "goalkeeper";
  if (/def|back|sweep/.test(t)) return "defender";
  if (/mid|half/.test(t)) return "midfielder";
  if (/forw|strik|attack|wing|front/.test(t)) return "forward";
  return null;
}

export type SquadCheck = { ok: true; cost: number } | { ok: false; error: string };

/** 11 different players from the pool in the 1-3-4-3 shape, inside the cap. */
export function checkSquad(ids: unknown, players: Map<string, { price: number; position: Position }>, cap: number): SquadCheck {
  if (!Array.isArray(ids)) return { ok: false, error: "Pick your players." };
  const list = ids.map((x) => String(x ?? ""));
  if (list.length !== SQUAD_SIZE) return { ok: false, error: `Pick exactly ${SQUAD_SIZE} players.` };
  if (new Set(list).size !== list.length) return { ok: false, error: "Each player can only be picked once." };
  let cost = 0;
  const have: Record<Position, number> = { goalkeeper: 0, defender: 0, midfielder: 0, forward: 0 };
  for (const id of list) {
    const p = players.get(id);
    if (!p) return { ok: false, error: "One of those players isn't available to pick." };
    cost += p.price; have[p.position]++;
  }
  for (const pos of POSITIONS) if (have[pos] !== FORMATION[pos]) return { ok: false, error: `You need ${FORMATION[pos]} ${FORMATION[pos] === 1 ? "goalkeeper" : POSITION_LABEL[pos].toLowerCase()}, and you have ${have[pos]}.` };
  if (cost > cap) return { ok: false, error: `That squad costs ${cost}, which is over the cap of ${cap}.` };
  return { ok: true, cost };
}

export interface SquadSettings { enabled: boolean; cap: number }
export function squadSettings(league: { squad?: unknown } | null): SquadSettings {
  const s = (league?.squad ?? {}) as Record<string, unknown>;
  const cap = Number(s.cap);
  return { enabled: s.enabled === true, cap: Number.isFinite(cap) ? Math.min(300, Math.max(50, Math.round(cap))) : DEFAULT_CAP };
}
/** What an association saves: on or off, and the salary cap (50 to 300). */
export const cleanSquadSettings = (v: unknown): SquadSettings => squadSettings({ squad: v });

