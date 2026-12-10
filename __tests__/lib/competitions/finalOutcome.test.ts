import { describe, expect, it } from "vitest";
import { plannedPeriods, runPeriods, settleFinal } from "@/lib/competitions/finalOutcome";
import { placingPosition, placingsFromResults } from "@/lib/competitions/placings";
import type { KnockoutStage } from "@/lib/competitions/tieBreaks";

const reduced: KnockoutStage[] = [{ type: "reduced_extra_time", periodMinutes: 5, startPlayers: 11, removePerPeriod: 2, finalPlayers: 3 }, { type: "shootout", kind: "penalty_shootout", takers: 5, suddenDeath: true }];
const et: KnockoutStage[] = [{ type: "extra_time", minutesEachWay: 5, goldenGoal: false }, { type: "shootout", kind: "penalty_shootout", takers: 5, suddenDeath: true }];

describe("plannedPeriods", () => {
  it("drops two players a period down to 3 v 3 sudden death", () => {
    const p = plannedPeriods(reduced);
    expect(p.map((x) => x.players)).toEqual([9, 7, 5, 3]);
    expect(p[3].sudden).toBe(true);
  });
});
describe("runPeriods", () => {
  it("is decided by the first period that separates the teams", () => {
    const r = runPeriods(reduced, { home: 1, away: 1 }, [{ home: 0, away: 0 }, { home: 1, away: 0 }]);
    expect(r.ok && r.decided).toBe("home");
    expect(r.ok && r.decidedBy).toBe("reduced_extra_time");
  });
  it("repeats 3 v 3 sudden death until a goal", () => {
    const r = runPeriods(reduced, { home: 0, away: 0 }, [0, 0, 0, 0, 0].map(() => ({ home: 0, away: 0 })));
    expect(r.ok && r.decided).toBeNull();
    expect(r.ok && r.next?.sudden).toBe(true);
  });
  it("needs both halves of extra time", () => {
    const r = runPeriods(et, { home: 2, away: 2 }, [{ home: 1, away: 0 }]);
    expect(r.ok && r.decided).toBeNull();
    const r2 = runPeriods(et, { home: 2, away: 2 }, [{ home: 1, away: 0 }, { home: 0, away: 0 }]);
    expect(r2.ok && r2.decidedBy).toBe("extra_time");
  });
  it("rejects a period after the match was decided", () => {
    expect(runPeriods(reduced, { home: 0, away: 0 }, [{ home: 1, away: 0 }, { home: 0, away: 0 }]).ok).toBe(false);
  });
});
describe("settleFinal", () => {
  it("declares a placing game a draw, with a reason", () => {
    const s = settleFinal({ stages: et, regulation: { home: 1, away: 1 }, periods: [], takers: 5, declareDraw: { reason: "time constraints" }, isPlacingGame: true });
    expect(s.ok && s.decision?.decidedBy).toBe("declared_draw");
    expect(s.ok && s.decision?.winner).toBeNull();
  });
  it("refuses a declared draw for a game that must have a winner", () => {
    expect(settleFinal({ stages: et, regulation: { home: 1, away: 1 }, takers: 5, declareDraw: { reason: "time" }, isPlacingGame: false }).ok).toBe(false);
  });
  it("records a regulation win", () => {
    const s = settleFinal({ stages: et, regulation: { home: 2, away: 1 }, takers: 5, isPlacingGame: false });
    expect(s.ok && s.decision?.decidedBy).toBe("regulation");
  });
  it("records the shootout as the deciding stage", () => {
    const s = settleFinal({ stages: et, regulation: { home: 1, away: 1 }, periods: [{ home: 0, away: 0 }, { home: 0, away: 0 }], shootoutRounds: { first: { home: 3, away: 2 }, suddenDeath: [] }, takers: 5, isPlacingGame: false });
    expect(s.ok && s.decision?.decidedBy).toBe("shootout");
  });
});
describe("placings", () => {
  it("finds placing games", () => {
    expect(placingPosition({ knockoutRoundLabel: "3rd v 4th" })).toBe(3);
    expect(placingPosition({ knockoutRoundLabel: "Semi final" })).toBeNull();
    expect(placingPosition({ finals: { name: "Grand Final", grandFinal: true } })).toBeNull();
  });
  it("gives both teams the higher position on a declared draw, then skips", () => {
    const p = placingsFromResults([{ position: 3, home: "a", away: "b", winner: null }, { position: 5, home: "c", away: "d", winner: "home" }]);
    expect(p).toEqual({ a: 3, b: 3, c: 5, d: 6 });
  });
});

describe("explicit placing positions", () => {
  it("uses placingFor and ignores cross-pool place labels without it", () => {
    expect(placingPosition({ placingFor: 3, knockoutRoundLabel: "Cross pool (place 2)" })).toBe(3);
    expect(placingPosition({ knockoutRoundLabel: "Cross pool (place 2)" })).toBeNull();
  });
});
