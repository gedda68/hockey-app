import { describe, it, expect } from "vitest";
import { PointsSystemSchema, SHOOTOUT_BONUS_POINTS, STANDARD_POINTS, describePoints, ladderRulesFrom, withStandardPoints } from "./pointsSystem";
import { computeTournamentLadders } from "@/lib/tournaments/ladders";

const draw = (id: string, h: string, a: string, so?: [number, number]) => ({ fixtureId: id, phase: "pool", poolId: "p", poolLabel: "Pool A", homeEntryId: h, awayEntryId: a, status: "completed", resultStatus: "approved", result: { resultType: "normal", homeScore: 1, awayScore: 1, ...(so ? { shootoutHomeScore: so[0], shootoutAwayScore: so[1] } : {}) } });
const win = (id: string, h: string, a: string) => ({ ...draw(id, h, a), result: { resultType: "normal", homeScore: 2, awayScore: 0 } });

describe("points system", () => {
  it("defaults to 3-1-0 and fills gaps", () => {
    expect(withStandardPoints(undefined)).toEqual(STANDARD_POINTS);
    expect(withStandardPoints({ pointsWin: 4 }).pointsDraw).toBe(1);
  });
  it("validates", () => {
    expect(PointsSystemSchema.safeParse(SHOOTOUT_BONUS_POINTS).success).toBe(true);
    expect(PointsSystemSchema.safeParse({ ...STANDARD_POINTS, pointsWin: 99 }).success).toBe(false);
    expect(PointsSystemSchema.safeParse({ ...STANDARD_POINTS, extra: 1 }).success).toBe(false);
  });
  it("describes a shootout bonus", () => {
    expect(describePoints(SHOOTOUT_BONUS_POINTS)).toContain("1 for the draw + 1 shootout bonus");
  });
  it("awards 4 for a win, 1 for a draw and a bonus for a shootout win", () => {
    const fixtures = [win("1", "a", "b"), draw("2", "a", "c", [3, 2]), draw("3", "b", "c")];
    const [l] = computeTournamentLadders(fixtures, { requiresApproval: true, ladderRules: ladderRulesFrom(SHOOTOUT_BONUS_POINTS) });
    const pts = Object.fromEntries(l.rows.map((r) => [r.entryId, r.pts]));
    expect(pts).toEqual({ a: 6, c: 2, b: 1 }); // a: win 4 + shootout win 2; c: shootout loss 1 + draw 1; b: loss 0 + draw 1
  });
  it("standard system gives the shootout winner 2", () => {
    const [l] = computeTournamentLadders([draw("1", "a", "b", [3, 2])], { requiresApproval: true, ladderRules: ladderRulesFrom(STANDARD_POINTS) });
    expect(l.rows.map((r) => [r.entryId, r.pts])).toEqual([["a", 2], ["b", 1]]);
  });
});
