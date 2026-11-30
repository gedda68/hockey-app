import { describe, it, expect } from "vitest";
import { evaluateEligibility, normaliseGender } from "@/lib/nominations/evaluateEligibility";
import type { NominationWindow } from "@/types/nominations";

const win = (o: Partial<NominationWindow> = {}) => ({
  windowId: "w", category: "rep-team", ageGroup: "U16", seasonYear: "2027", title: "U16",
  minBirthYear: 2011, maxBirthYear: 2012, requiresFinancialMembership: false, ...o,
}) as unknown as NominationWindow;

describe("evaluateEligibility", () => {
  it("accepts a player in the birth-year range", () => {
    expect(evaluateEligibility(win(), { dateOfBirth: "2011-05-01" }).eligible).toBe(true);
  });
  it("blocks outside the range and with no date of birth", () => {
    expect(evaluateEligibility(win(), { dateOfBirth: "2008-01-01" }).blocks[0].code).toBe("AGE");
    expect(evaluateEligibility(win(), {}).blocks[0].code).toBe("NO_DOB");
  });
  it("enforces gender when the window is restricted", () => {
    const w = win({ gender: "female" });
    expect(evaluateEligibility(w, { dateOfBirth: "2011-05-01", gender: "Male" }).blocks[0].code).toBe("GENDER");
    expect(evaluateEligibility(w, { dateOfBirth: "2011-05-01", gender: "F" }).eligible).toBe(true);
    expect(evaluateEligibility(w, { dateOfBirth: "2011-05-01" }).warnings[0].code).toBe("GENDER_UNKNOWN");
  });
  it("blocks on financial status, ban and suspension", () => {
    const r = evaluateEligibility(win({ requiresFinancialMembership: true }), { dateOfBirth: "2011-05-01", financial: false, banned: true, suspended: true });
    expect(r.blocks.map((b) => b.code).sort()).toEqual(["BANNED", "FINANCIAL", "SUSPENDED"]);
  });
  it("blue card: warning when nominated, block when decided", () => {
    const w = win({ category: "club-position", positionRole: "coach", minBirthYear: undefined, maxBirthYear: undefined } as unknown as Partial<NominationWindow>);
    const member = { personalInfo: { dateOfBirth: "1980-01-01" }, roles: [] };
    const n = evaluateEligibility(w, { member }, "nominate");
    expect(n.eligible).toBe(true);
    expect(n.warnings[0].code).toBe("BLUE_CARD");
    expect(n.blueCard?.state).toBe("missing");
    expect(evaluateEligibility(w, { member }, "decide").eligible).toBe(false);
    const ok = { ...member, blueCard: { cardNumber: "1", status: "Valid", expiryDate: "2099-01-01" } };
    expect(evaluateEligibility(w, { member: ok }, "decide").eligible).toBe(true);
  });
  it("normalises gender", () => {
    expect(normaliseGender("Woman")).toBe("female");
    expect(normaliseGender("x")).toBeNull();
  });
});

import { meetsOpportunity } from "@/lib/nominations/evaluateEligibility";

describe("meetsOpportunity (forms and lists)", () => {
  const opp = (tournamentGender: string) => ({ season: "2027", tournamentGender, eligibilityRange: { minAge: 14, maxAge: 16 } });
  it("checks age against the group's range", () => {
    expect(meetsOpportunity({ dateOfBirth: "2012-03-01", gender: "male" }, opp("mixed"))).toBe(true); // 15
    expect(meetsOpportunity({ dateOfBirth: "2005-03-01", gender: "male" }, opp("mixed"))).toBe(false);
    expect(meetsOpportunity({ gender: "male" }, opp("mixed"))).toBe(false);
  });
  it("a female player is not eligible for a male tournament (female contains 'male')", () => {
    expect(meetsOpportunity({ dateOfBirth: "2012-03-01", gender: "Female" }, opp("male"))).toBe(false);
    expect(meetsOpportunity({ dateOfBirth: "2012-03-01", gender: "Female" }, opp("female"))).toBe(true);
    expect(meetsOpportunity({ dateOfBirth: "2012-03-01", gender: "M" }, opp("male"))).toBe(true);
    expect(meetsOpportunity({ dateOfBirth: "2012-03-01" }, opp("female"))).toBe(false);
  });
});
