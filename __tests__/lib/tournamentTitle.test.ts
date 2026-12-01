import { describe, expect, it } from "vitest";
import { tournamentTitle } from "@/lib/tournaments/title";
import { rangeWithBand } from "@/types/nominations";

describe("tournamentTitle", () => {
  it("follows [YEAR] [AGE] [GENDER] Championships - [LOCATION]", () => {
    expect(tournamentTitle({ season: 2027, ageGroup: "Under 21", gender: "male", location: "Brisbane" })).toBe("2027 U21 Men's Championships - Brisbane");
    expect(tournamentTitle({ season: 2027, ageGroup: "Masters 34", gender: "male", location: "Gold Coast" })).toBe("2027 34+ Men's Masters Championships - Gold Coast");
    expect(tournamentTitle({ season: 2027, ageGroup: "Masters 35", gender: "female", location: "Rockhampton" })).toBe("2027 35+ Women's Masters Championships - Rockhampton");
    expect(tournamentTitle({ season: 2027, ageGroup: "Under 14", gender: "female", location: "Townsville" })).toBe("2027 U14 Girls Championships - Townsville");
  });
  it("uses the tournament's own masters age and tolerates a missing location", () => {
    expect(tournamentTitle({ season: 2027, ageGroup: "Masters 34", gender: "female", minAge: 35 })).toBe("2027 35+ Women's Masters Championships");
    expect(tournamentTitle({ season: 2027, ageGroup: "Open", gender: "mixed" })).toBe("2027 Open Mixed Championships");
  });
});

describe("rangeWithBand", () => {
  it("a tournament band replaces the group default", () => {
    const r = rangeWithBand("Masters 34", { minAge: 35, maxAge: 44 })!;
    expect([r.minAge, r.maxAge]).toEqual([35, 44]);
    const open = rangeWithBand("Masters 34", { minAge: 35, maxAge: null })!;
    expect(open.maxAge).toBeNull();
  });
  it("falls back to the group default with no band", () => {
    expect(rangeWithBand("Under 18", {})!.minAge).toBe(16);
  });
});
