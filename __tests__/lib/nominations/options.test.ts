import { describe, expect, it } from "vitest";
import { ageGroupOptions, seasonOptions } from "@/lib/nominations/options";

describe("nomination screen options", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  it("offers the current and next three seasons even with no rosters", () => {
    expect(seasonOptions([], now)).toEqual(["2029", "2028", "2027", "2026"]);
  });
  it("keeps seasons that already have rosters, newest first, ignoring junk", () => {
    expect(seasonOptions(["2024", null, "x", "2027"], now)).toEqual(["2029", "2028", "2027", "2026", "2024"]);
  });
  it("offers the standard age groups with no rosters", () => {
    expect(ageGroupOptions([])).toEqual(["Under 10", "Under 12", "Under 14", "Under 16", "Under 18", "Open"]);
  });
  it("adds roster age groups without duplicates, youngest first", () => {
    expect(ageGroupOptions(["Under 12", "Under 13 Boys", " Masters 35+ "])).toEqual(["Under 10", "Under 12", "Under 13 Boys", "Under 14", "Under 16", "Under 18", "Masters 35+", "Open"]);
  });
});

import { eligibilityDetail, getEligibilityRange, isEligibleForAgeGroup } from "@/types/nominations";
describe("eligibility banner detail", () => {
  it("Under 18 in 2027 is born 2011, 2010 & 2009", () => {
    expect(eligibilityDetail(getEligibilityRange("Under 18")!, 2027)).toBe("Ages 16–18 by 31/12/2027. Born in 2011, 2010 & 2009");
  });
  it("Opens in 2027 is 18+, born 2009 and earlier", () => {
    const r = getEligibilityRange("Open")!;
    expect(eligibilityDetail(r, 2027)).toBe("Age 18+ by 31/12/2027. Born in 2009 and earlier");
    expect(isEligibleForAgeGroup("2009-06-01", "Open", 2027)).toBe(true);
    expect(isEligibleForAgeGroup("2010-06-01", "Open", 2027)).toBe(false);
  });
});
