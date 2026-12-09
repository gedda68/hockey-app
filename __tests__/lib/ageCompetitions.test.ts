import { describe, expect, it } from "vitest";
import { ageCategoryFromName, competitionAgeCategory } from "@/lib/public/ageCompetitions";

describe("age category", () => {
  it.each([
    ["Under 14 Boys", "junior"], ["U12 Mixed", "junior"], ["Junior Finals", "junior"],
    ["Masters O40", "masters"], ["Veterans Div 1", "masters"], ["Over 35 Women", "masters"], ["45+ Mixed", "masters"],
    ["BHL 1", "senior"], ["Premier League", "senior"], ["Open Men", "senior"],
  ])("%s is %s", (name, cat) => expect(ageCategoryFromName(name)).toBe(cat));
  it("prefers the divisions' own category when they agree", () => {
    expect(competitionAgeCategory("Saturday Comp", ["junior", "junior"])).toBe("junior");
    expect(competitionAgeCategory("Saturday Comp", ["junior", "senior"])).toBe("senior");
  });
});
