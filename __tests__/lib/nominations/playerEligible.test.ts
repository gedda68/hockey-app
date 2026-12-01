import { describe, expect, it } from "vitest";
import { playerEligible } from "@/lib/nominations/playerEligible";
import { eligibilityDetail, getEligibilityRange } from "@/types/nominations";

const player = (dob: string, gender = "Male") => ({ dateOfBirth: dob, gender, roles: ["player"] });
describe("playerEligible", () => {
  it("accepts an age-eligible player", () => expect(playerEligible(player("2010-03-01"), "Under 18", 2027, "mixed")).toBe(true));
  it("rejects too young or too old", () => {
    expect(playerEligible(player("2012-03-01"), "Under 18", 2027, "mixed")).toBe(false);
    expect(playerEligible(player("2008-03-01"), "Under 18", 2027, "mixed")).toBe(false);
  });
  it("opens is 18+ in the season year", () => {
    expect(playerEligible(player("2009-12-31"), "Open", 2027, "mixed")).toBe(true);
    expect(playerEligible(player("2010-01-01"), "Open", 2027, "mixed")).toBe(false);
  });
  it("masters is eligible the year they turn the age", () => {
    expect(playerEligible(player("1992-05-05"), "Masters 35", 2027, "mixed")).toBe(true);
    expect(playerEligible(player("1993-05-05"), "Masters 35", 2027, "mixed")).toBe(false);
    expect(playerEligible(player("1992-05-05"), "Masters 35+", 2027, "mixed")).toBe(true);
    expect(eligibilityDetail(getEligibilityRange("Masters 55")!, 2027)).toBe("Age 55+ by 31/12/2027. Born in 1972 and earlier");
  });
  it("respects tournament gender, and needs a player role", () => {
    expect(playerEligible(player("2010-03-01", "Female"), "Under 18", 2027, "male")).toBe(false);
    expect(playerEligible(player("2010-03-01", "Female"), "Under 18", 2027, "female")).toBe(true);
    expect(playerEligible({ dateOfBirth: "2010-03-01", roles: ["coach"] }, "Under 18", 2027, "mixed")).toBe(false);
  });
});

import { evaluatePositions } from "@/lib/nominations/positions";
describe("masters bands", () => {
  const r = (g: string) => getEligibilityRange(g)!;
  it("34s are 34-43, 44s are 44-53, 54s are 54 and up", () => {
    expect([r("Men's Masters 34s").minAge, r("Men's Masters 34s").maxAge]).toEqual([34, 43]);
    expect([r("Men's Masters 44s").minAge, r("Men's Masters 44s").maxAge]).toEqual([44, 53]);
    expect([r("Men's Masters 54s").minAge, r("Men's Masters 54s").maxAge]).toEqual([54, null]);
  });
  it("applies by birth year", () => {
    expect(playerEligible(player("1983-01-01"), "Masters 44", 2027, "mixed")).toBe(true);
    expect(playerEligible(player("1973-01-01"), "Masters 44", 2027, "mixed")).toBe(false);
    expect(eligibilityDetail(r("Masters 44"), 2027)).toBe("Ages 44–53 by 31/12/2027. Born in 1983, 1982, 1981, 1980, 1979, 1978, 1977, 1976, 1975 & 1974");
  });
});
describe("manager is open to any member", () => {
  it("a member with no role can be manager but not coach", () => {
    const v = evaluatePositions({ dateOfBirth: "1985-01-01", roles: [] }, "Open", 2027, []);
    expect(v.find((x) => x.position === "manager")!.allowed).toBe(true);
    expect(v.find((x) => x.position === "head_coach")!.allowed).toBe(false);
  });
  it("a coach can also be selector", () => {
    const v = evaluatePositions({ dateOfBirth: "1985-01-01", roles: ["coach"] }, "Open", 2027, [{ ageGroup: "Open", position: "head_coach" }]);
    expect(v.find((x) => x.position === "selector")!.allowed).toBe(true);
  });
});
