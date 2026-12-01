import { describe, expect, it } from "vitest";
import { rankCandidates, workloadIssues, type Candidate } from "@/lib/officiating/allocation";

// Saturday 5 Dec 2026, 9:00 Brisbane = 2026-12-04T23:00:00Z
const at = "2026-12-04T23:00:00.000Z";
const mins = (m: number) => ({ start: new Date(new Date(at).getTime() + m * 60000).toISOString() });

describe("workloadIssues", () => {
  it("is quiet for a free official, and without a start time", () => {
    expect(workloadIssues([], at)).toEqual([]);
    expect(workloadIssues([mins(0)], null)).toEqual([]);
    expect(workloadIssues([mins(240)], at)).toEqual([]);
  });
  it("warns about a game starting within 90 minutes, before or after", () => {
    expect(workloadIssues([mins(60)], at).map((i) => i.code)).toContain("TOO_CLOSE");
    expect(workloadIssues([mins(-30)], at).map((i) => i.code)).toContain("TOO_CLOSE");
    expect(workloadIssues([mins(90)], at).map((i) => i.code)).not.toContain("TOO_CLOSE");
  });
  it("warns when this would be a fourth game on the local day, not the UTC day", () => {
    const three = [mins(120), mins(240), mins(360)];
    expect(workloadIssues(three, at).map((i) => i.code)).toContain("DAY_FULL");
    expect(workloadIssues(three.slice(0, 2), at).map((i) => i.code)).not.toContain("DAY_FULL");
    // 11pm Brisbane the night before is a different local day even though it is the same UTC day
    expect(workloadIssues([{ start: "2026-12-04T13:00:00.000Z" }, ...three.slice(0, 2)], at).map((i) => i.code)).not.toContain("DAY_FULL");
  });
  it("warns on a seventh game in a week", () => {
    const six = [1, 2, 3, 4, 5, 6].map((d) => mins(d * 1440 * 0.5));
    expect(workloadIssues(six, at).map((i) => i.code)).toContain("WEEK_FULL");
    expect(workloadIssues(six.slice(0, 5), at).map((i) => i.code)).not.toContain("WEEK_FULL");
  });
});

const base: Candidate = { id: "a", blocked: false, coiWarnings: 0, suitability: "suitable", heldRank: 2, minRank: 2, workload: [], gamesThisSeason: 0 };

describe("rankCandidates", () => {
  it("puts blocked and unsuitable officials last, in the blocked tier", () => {
    const r = rankCandidates([{ ...base, id: "x", blocked: true }, { ...base, id: "y", suitability: "blocked" }, { ...base, id: "z" }]);
    expect(r.map((c) => c.id)).toEqual(["z", "x", "y"].sort((a, b) => (a === "z" ? -1 : b === "z" ? 1 : a.localeCompare(b))));
    expect(r.filter((c) => c.tier === "blocked")).toHaveLength(2);
  });
  it("prefers a clean, lightly used, right-level official", () => {
    const r = rankCandidates([
      { ...base, id: "busy", workload: [{ code: "DAY_FULL", severity: "warn", message: "" }], gamesThisSeason: 12 },
      { ...base, id: "overqualified", heldRank: 5 },
      { ...base, id: "unverified", suitability: "warning" },
      { ...base, id: "fresh" },
      { ...base, id: "limited", allocationAvailability: "limited" },
    ]);
    expect(r[0].id).toBe("fresh");
    expect(r[0].tier).toBe("recommended");
    expect(r.at(-1)!.id).toBe("busy");
    expect(r.findIndex((c) => c.id === "overqualified")).toBeLessThan(r.findIndex((c) => c.id === "unverified"));
  });
  it("spreads games: fewer so far wins a tie", () => {
    const r = rankCandidates([{ ...base, id: "a", gamesThisSeason: 0 }, { ...base, id: "b", gamesThisSeason: 0 }, { ...base, id: "c", gamesThisSeason: 2 }]);
    expect(r.map((c) => c.id)).toEqual(["a", "b", "c"]);
  });
  it("does not penalise level when the slot has no requirement", () => {
    expect(rankCandidates([{ ...base, minRank: 0, heldRank: 5 }])[0].score).toBe(100);
  });
});
