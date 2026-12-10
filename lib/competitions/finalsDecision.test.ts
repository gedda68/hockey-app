import { describe, it, expect } from "vitest";
import { drawnFinalNeedsWinner, isFinalsFixture, takersFor, validShootoutRounds } from "./finalsDecision";

describe("finals", () => {
  it("treats every season finals game and every rep knockout game as a final", () => {
    expect(isFinalsFixture({ matchLevel: "finals" })).toBe(true);
    expect(isFinalsFixture({ matchLevel: "Final" })).toBe(true);
    expect(isFinalsFixture({ phase: "knockout" })).toBe(true);
    expect(isFinalsFixture({ phase: "pool" })).toBe(false);
    expect(isFinalsFixture({ matchLevel: "regular" })).toBe(false);
  });
  it("a level final needs a winner until a shootout separates the teams", () => {
    expect(drawnFinalNeedsWinner({ resultType: "normal", homeScore: 2, awayScore: 2 })).toBe(true);
    expect(drawnFinalNeedsWinner({ resultType: "normal", homeScore: 2, awayScore: 2, shootoutHomeScore: 4, shootoutAwayScore: 4 })).toBe(true);
    expect(drawnFinalNeedsWinner({ resultType: "normal", homeScore: 2, awayScore: 2, shootoutHomeScore: 4, shootoutAwayScore: 3 })).toBe(false);
    expect(drawnFinalNeedsWinner({ resultType: "normal", homeScore: 3, awayScore: 2 })).toBe(false);
    expect(drawnFinalNeedsWinner({ resultType: "forfeit", homeScore: 0, awayScore: 0 })).toBe(false);
    expect(drawnFinalNeedsWinner(null)).toBe(false);
  });
  it("takes the shooters from the configured shootout, else 5 field / 3 indoor", () => {
    expect(takersFor([{ type: "shootout", kind: "stroke_shootout", takers: 3, suddenDeath: true }])).toBe(3);
    expect(takersFor(undefined)).toBe(5);
    expect(takersFor([], "indoor")).toBe(3);
  });
});

describe("shootout rounds", () => {
  it("decides after the first round when the totals differ", () => {
    expect(validShootoutRounds({ first: { home: 4, away: 2 }, suddenDeath: [] }, 5)).toMatchObject({ ok: true, home: 4, away: 2, winner: "home" });
    expect(validShootoutRounds({ first: { home: 4, away: 2 }, suddenDeath: [{ home: true, away: false }] }, 5).ok).toBe(false);
  });
  it("is level after the first round: sudden death one for one until a pair separates", () => {
    expect(validShootoutRounds({ first: { home: 3, away: 3 }, suddenDeath: [] }, 5).ok).toBe(false);
    const r = validShootoutRounds({ first: { home: 3, away: 3 }, suddenDeath: [{ home: true, away: true }, { home: false, away: false }, { home: false, away: true }] }, 5);
    expect(r).toMatchObject({ ok: true, home: 4, away: 5, winner: "away" });
  });
  it("rejects a level last round, a decided round followed by more, and goals above the shots taken", () => {
    expect(validShootoutRounds({ first: { home: 3, away: 3 }, suddenDeath: [{ home: true, away: true }] }, 5).ok).toBe(false);
    expect(validShootoutRounds({ first: { home: 3, away: 3 }, suddenDeath: [{ home: true, away: false }, { home: true, away: false }] }, 5).ok).toBe(false);
    expect(validShootoutRounds({ first: { home: 6, away: 3 }, suddenDeath: [] }, 5).ok).toBe(false);
    expect(validShootoutRounds({ first: { home: 2, away: 2 }, suddenDeath: [] }, 3).ok).toBe(false);
  });
});
