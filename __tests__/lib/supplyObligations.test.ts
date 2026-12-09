import { describe, it, expect } from "vitest";
import { supplyRows, validPenalty, validSupply } from "@/lib/officiating/supplyObligations";

describe("supply obligations", () => {
  it("validates the obligation", () => {
    expect(validSupply({ umpires: 2, technical: 1 }).ok).toBe(true);
    expect(validSupply({ umpires: -1 }).ok).toBe(false);
    expect(validSupply({ umpires: 1.5 }).ok).toBe(false);
  });
  it("finds each association's shortfall", () => {
    const rows = supplyRows({ umpires: 2, technical: 1 }, ["a", "b", "c"], new Map([["a", { umpires: 2, technical: 1 }], ["b", { umpires: 1, technical: 0 }]]));
    expect(rows.map((r) => [r.associationId, r.shortUmpires, r.shortTechnical, r.met])).toEqual([["a", 0, 0, true], ["b", 1, 1, false], ["c", 2, 1, false]]);
  });
  it("validates penalties", () => {
    const ok = ["a"];
    expect(validPenalty({ associationId: "a", kind: "fine", amountCents: 5000, reason: "No umpires" }, ok).ok).toBe(true);
    expect(validPenalty({ associationId: "z", kind: "fine", amountCents: 5000, reason: "No umpires" }, ok).ok).toBe(false);
    expect(validPenalty({ associationId: "a", kind: "fine", amountCents: 0, reason: "No umpires" }, ok).ok).toBe(false);
    expect(validPenalty({ associationId: "a", kind: "points_deduction", teamId: "t1", points: 3, reason: "Short" }, ok).ok).toBe(true);
    expect(validPenalty({ associationId: "a", kind: "points_deduction", points: 3, reason: "Short" }, ok).ok).toBe(false);
    expect(validPenalty({ associationId: "a", kind: "team_suspension", teamId: "t1", reason: "Short" }, ok).ok).toBe(true);
    expect(validPenalty({ associationId: "a", kind: "team_suspension", teamId: "t1", reason: "" }, ok).ok).toBe(false);
  });
});
