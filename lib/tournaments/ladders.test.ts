import { describe, it, expect } from "vitest";
import { computeTournamentLadders } from "./ladders";

const fx = (id: string, h: string, a: string, hs: number, as: number, extra: Record<string, unknown> = {}) => ({ fixtureId: id, phase: "pool", poolId: "pA", poolLabel: "Pool A", homeEntryId: h, awayEntryId: a, homeTeamName: h.toUpperCase(), awayTeamName: a.toUpperCase(), status: "completed", resultStatus: "approved", result: { resultType: "normal", homeScore: hs, awayScore: as }, ...extra });

describe("computeTournamentLadders", () => {
  const fixtures = [fx("1", "a", "b", 2, 0), fx("2", "b", "c", 1, 1), fx("3", "a", "c", 0, 3), fx("k", "a", "b", 9, 0, { phase: "knockout" })];
  it("ranks each pool by points then goal difference, ignoring knockouts", () => {
    const [l] = computeTournamentLadders(fixtures, { requiresApproval: true });
    expect(l.label).toBe("Pool A");
    expect(l.rows.map((r) => [r.entryId, r.pts])).toEqual([["c", 4], ["a", 3], ["b", 1]]);
  });
  it("applies a points deduction and shows it", () => {
    const [l] = computeTournamentLadders(fixtures, { requiresApproval: true, adjustments: [{ adjustmentId: "x", teamId: "c", points: -2, reason: "r", createdAt: "", createdBy: "" }] });
    expect(l.rows[0].entryId).toBe("a");
    expect(l.rows.find((r) => r.entryId === "c")).toMatchObject({ pts: 2, adjustment: -2 });
  });
  it("counts a forfeit and keeps pools apart", () => {
    const ls = computeTournamentLadders([fx("1", "a", "b", 0, 3, { result: { resultType: "forfeit", forfeitingTeamId: "a", homeScore: 0, awayScore: 3 } }), fx("2", "x", "y", 1, 0, { poolId: "pB", poolLabel: "Pool B" })], { requiresApproval: true });
    expect(ls.map((l) => l.label)).toEqual(["Pool A", "Pool B"]);
    expect(ls[0].rows[0]).toMatchObject({ entryId: "b", pts: 3, gf: 3 });
  });
  it("waits for approval when the tournament requires it", () => {
    const [l] = computeTournamentLadders([fx("1", "a", "b", 2, 0, { resultStatus: "submitted" })], { requiresApproval: true });
    expect(l.rows.every((r) => r.p === 0)).toBe(true);
  });
});
