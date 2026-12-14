import { describe, expect, it } from "vitest";
import { keeperOnField, lineupKeepers, startingKeeperProblem } from "@/lib/competitions/matchLineup";

const p = (memberId: string, o: Record<string, unknown> = {}) => ({ memberId, ...o });

describe("match goalkeepers", () => {
  const lineup = [p("a"), p("gk1", { isGoalkeeper: true, started: true }), p("gk2", { isGoalkeeper: true }), p("gk3", { isGoalkeeper: true, didNotPlay: true })];

  it("lists keepers with the starter first and leaves out those who never played", () => {
    expect(lineupKeepers([p("gk2", { isGoalkeeper: true }), p("gk1", { isGoalkeeper: true, started: true })])).toEqual(["gk1", "gk2"]);
    expect(lineupKeepers(lineup)).toEqual(["gk1", "gk2"]);
    expect(lineupKeepers(null)).toEqual([]);
  });

  it("starts with the starting keeper and follows the one chosen after a swap", () => {
    expect(keeperOnField(lineup)).toBe("gk1");
    expect(keeperOnField(lineup, "gk2")).toBe("gk2");
    expect(keeperOnField(lineup, "someone-else")).toBe("gk1");
    expect(keeperOnField([p("a")])).toBeNull();
  });

  it("wants a keeper among the starters", () => {
    expect(startingKeeperProblem([p("a", { started: true }), p("gk", { isGoalkeeper: true })])).toMatch(/starting line-up/);
    expect(startingKeeperProblem([p("a", { started: true }), p("gk", { isGoalkeeper: true, started: true })])).toBeNull();
    expect(startingKeeperProblem([p("a"), p("gk", { isGoalkeeper: true })])).toBeNull(); // no starting side marked
    expect(startingKeeperProblem([])).toBeNull();
  });
});
