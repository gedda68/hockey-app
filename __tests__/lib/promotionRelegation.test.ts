import { describe, it, expect } from "vitest";
import { PR_OFF, describePromotionRelegation, readPromotionRelegation, rolloverOptionFor, zonesFor } from "@/lib/competitions/promotionRelegation";
import { planCompetition } from "@/lib/season/rollover";

const divs = ["d1", "d2", "d3"];
const ladder = ["a", "b", "c", "d", "e", "f", "g", "h", "i"];
const divisionOf = { a: "d1", b: "d1", c: "d1", d: "d2", e: "d2", f: "d2", g: "d3", h: "d3", i: "d3" };

describe("optional promotion and relegation", () => {
  it("is off unless a competition switches it on", () => {
    expect(readPromotionRelegation(undefined)).toEqual(PR_OFF);
    expect(readPromotionRelegation({ enabled: "yes" })).toEqual(PR_OFF);
    expect(readPromotionRelegation({ enabled: true, promote: 2, relegate: 1 })).toEqual({ enabled: true, promote: 2, relegate: 1 });
    expect(describePromotionRelegation(PR_OFF)).toMatch(/^Off/);
  });
  it("marks no places while off, or with a single division", () => {
    expect(zonesFor(PR_OFF, divs, ladder, divisionOf).size).toBe(0);
    expect(zonesFor({ enabled: true, promote: 1, relegate: 1 }, ["d1"], ladder, divisionOf).size).toBe(0);
  });
  it("marks promotion and relegation places within each division, never above the top or below the lowest", () => {
    const z = zonesFor({ enabled: true, promote: 1, relegate: 1 }, divs, ladder, divisionOf);
    expect(z.get("a")).toBeUndefined(); // top of the top division
    expect(z.get("c")).toBe("relegation");
    expect(z.get("d")).toBe("promotion");
    expect(z.get("f")).toBe("relegation");
    expect(z.get("g")).toBe("promotion");
    expect(z.get("i")).toBeUndefined(); // bottom of the lowest division
  });
  it("starts the rollover from the competition's own setting", () => {
    expect(rolloverOptionFor(PR_OFF).mode).toBe("same");
    expect(rolloverOptionFor({ enabled: true, promote: 2, relegate: 3 })).toEqual({ mode: "tiers", promote: 2, relegate: 3 });
  });
  it("lets a team stay in its division at rollover", () => {
    const sc = { seasonCompetitionId: "bhl-2026", divisions: divs.map((d) => ({ divisionId: d })) };
    const teams = ladder.map((t) => ({ teamId: t, competitionDivisionId: (divisionOf as Record<string, string>)[t] }));
    const base = planCompetition(sc, teams, ladder, "2026", "2027", { mode: "tiers", promote: 1, relegate: 1 }, new Set(), "BHL");
    expect(base.teams.find((t) => t.teamId === "d")?.outcome).toBe("promoted");
    const kept = planCompetition(sc, teams, ladder, "2026", "2027", { mode: "tiers", promote: 1, relegate: 1, stay: ["d"] }, new Set(), "BHL");
    const d = kept.teams.find((t) => t.teamId === "d");
    expect(d?.outcome).toBe("same");
    expect(d?.toDivisionId).toBe("d2");
    expect(kept.teams.find((t) => t.teamId === "c")?.outcome).toBe("relegated");
  });
});
