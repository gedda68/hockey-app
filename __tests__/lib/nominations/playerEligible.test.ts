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
    expect(eligibilityDetail(getEligibilityRange("Masters 35")!, 2027)).toBe("Age 35+ by 31/12/2027. Born in 1992 and earlier");
  });
  it("respects tournament gender, and needs a player role", () => {
    expect(playerEligible(player("2010-03-01", "Female"), "Under 18", 2027, "male")).toBe(false);
    expect(playerEligible(player("2010-03-01", "Female"), "Under 18", 2027, "female")).toBe(true);
    expect(playerEligible({ dateOfBirth: "2010-03-01", roles: ["coach"] }, "Under 18", 2027, "mixed")).toBe(false);
  });
});
