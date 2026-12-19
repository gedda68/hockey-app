import { describe, expect, it } from "vitest";
import { bestOnGroundPoints, checkSquad, eventPoints, gamePoints, goalsConceded, playerPrice } from "@/lib/fantasy/squadRules";

const ev = (kind: string, memberId: string, teamId = "H", origin?: string) => ({ kind, memberId, teamId, origin });

describe("squad scoring", () => {
  it("2 for a field goal, 1 for a corner goal, stroke and shootout goal; cards take points off", () => {
    const e = [ev("goal", "p", "H", "field"), ev("goal", "p", "H"), ev("goal", "p", "H", "penalty_corner"), ev("penalty_stroke_goal", "p"), ev("shootout_goal", "p"), ev("green_card", "p"), ev("yellow_card", "p"), ev("red_card", "p"), ev("bonus_goal", "p"), ev("gk_save", "p"), ev("goal", "other")];
    expect(eventPoints(e, "p")).toBe(2 + 2 + 1 + 1 + 1 - 1 - 2 - 5);
  });
  it("3-2-1 for best on ground, ties share the higher award", () => {
    const m = bestOnGroundPoints([{ memberId: "a", points: 6 }, { memberId: "b", points: 6 }, { memberId: "c", points: 4 }, { memberId: "d", points: 2 }, { memberId: "e", points: 0 }]);
    expect([...m.entries()]).toEqual([["a", 3], ["b", 3], ["c", 1]]);
  });
  it("keeper clean sheet counts only when the keeper played and nothing was conceded", () => {
    const gk = { memberId: "k", teamId: "H", isGoalkeeper: true, didNotPlay: false };
    expect(gamePoints({ player: gk, events: [ev("goal", "x", "A", "field")], best: new Map() })).toBe(0);
    expect(gamePoints({ player: gk, events: [ev("shootout_goal", "x", "A")], best: new Map() })).toBe(3); // shootout goals aren't conceded
    expect(gamePoints({ player: gk, events: [], best: new Map([["k", 3]]) })).toBe(6);
    expect(gamePoints({ player: { ...gk, didNotPlay: true }, events: [], best: new Map() })).toBe(0);
    expect(gamePoints({ player: { ...gk, isGoalkeeper: false }, events: [], best: new Map() })).toBe(0);
    expect(goalsConceded([ev("bonus_goal", "x", "A")], "H")).toBe(1);
  });
});

describe("prices and squads", () => {
  it("prices from form, between 4 and 15", () => {
    expect(playerPrice(0, 0)).toBe(7);
    expect(playerPrice(0, 5)).toBe(5);
    expect(playerPrice(40, 5)).toBe(15);
    expect(playerPrice(-30, 3)).toBe(4);
  });
  const prices = new Map(Array.from({ length: 14 }, (_, i) => [`p${i}`, 9] as [string, number]));
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
  it("needs 11 different available players inside the cap", () => {
    expect(checkSquad(ids(11), prices, 100)).toEqual({ ok: true, cost: 99 });
    expect(checkSquad(ids(10), prices, 100).ok).toBe(false);
    expect(checkSquad([...ids(10), "p0"], prices, 100).ok).toBe(false);
    expect(checkSquad([...ids(10), "zz"], prices, 100).ok).toBe(false);
    expect(checkSquad(ids(11), prices, 98).ok).toBe(false);
    expect(checkSquad("x", prices, 100).ok).toBe(false);
  });
});
