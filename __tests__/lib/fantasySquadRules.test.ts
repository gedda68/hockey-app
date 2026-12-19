import { describe, expect, it } from "vitest";
import { bestOnGroundPoints, checkSquad, positionOf, eventPoints, gamePoints, goalsConceded, playerPrice } from "@/lib/fantasy/squadRules";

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
  const shape = ["goalkeeper", "defender", "defender", "defender", "midfielder", "midfielder", "midfielder", "midfielder", "forward", "forward", "forward", "forward", "defender", "goalkeeper"] as const;
  const prices = new Map<string, { price: number; position: (typeof shape)[number] | null; club: string }>(shape.map((position, i) => [`p${i}`, { price: 9, position, club: `c${i % 4}` }]));
  prices.set("flex1", { price: 9, position: null, club: "c9" });
  prices.set("flex2", { price: 9, position: null, club: "c9" });
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
  const ok11 = [...ids(8), "p8", "p9", "p10"]; // 1 gk, 3 def, 4 mid, 3 fwd
  it("needs 11 different available players in the 1-3-4-3 shape inside the cap", () => {
    expect(checkSquad(ok11, prices, 100)).toEqual({ ok: true, cost: 99 });
    expect(checkSquad(ids(10), prices, 100).ok).toBe(false);
    expect(checkSquad([...ids(10), "p0"], prices, 100).ok).toBe(false);
    expect(checkSquad([...ids(10), "zz"], prices, 100).ok).toBe(false);
    expect(checkSquad(ok11, prices, 98).ok).toBe(false);
    expect(checkSquad("x", prices, 100).ok).toBe(false);
  });
  it("says which line is wrong", () => {
    expect(checkSquad(["p0", "p13", "p1", "p2", "p4", "p5", "p6", "p7", "p8", "p9", "p10"], prices, 100)).toEqual({ ok: false, error: "You can only have 1 goalkeeper." });
    expect(checkSquad([...ids(7), "p8", "p9", "p10", "p11"], prices, 100)).toEqual({ ok: false, error: "You can only have 3 strikers." });
  });
  it("players with no position fill whichever line is short, and no more than 4 from one club", () => {
    expect(checkSquad([...ids(7), "p8", "p9", "p10", "flex1"], prices, 100)).toEqual({ ok: true, cost: 99 }); // 3 mid + a flexible one
    expect(checkSquad([...ids(6), "p8", "p9", "p10", "flex1", "flex2"], prices, 100).ok).toBe(true); // 2 mid + 2 flexible
    expect(checkSquad([...ids(8), "p8", "p9", "flex1"], prices, 100).ok).toBe(true); // flexible fills the third striker
    expect(checkSquad(["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p8", "p9", "p10", "p11"], prices, 100).ok).toBe(false); // 4 strikers, 3 midfielders
    const same = new Map(prices); for (const id of ok11) same.set(id, { ...same.get(id)!, club: "one" });
    expect(checkSquad(ok11, same, 100)).toEqual({ ok: false, error: "You can pick at most 4 players from one club." });
    const four = new Map(prices); ok11.slice(0, 4).forEach((id) => four.set(id, { ...four.get(id)!, club: "one" }));
    expect(checkSquad(ok11, four, 100).ok).toBe(true);
  });
  it("reads positions from free text", () => {
    expect(["Goalkeeper", "GK", "Defence", "Defender", "Fullback", "Midfield", "Midfielder", "Forward", "Striker", "Winger", "", undefined].map(positionOf)).toEqual(["goalkeeper", "goalkeeper", "defender", "defender", "defender", "midfielder", "midfielder", "forward", "forward", "forward", null, null]);
  });
});
