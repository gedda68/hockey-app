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

describe("accreditation and safety requirements on a window", () => {
  const positionWin = (extra: Record<string, unknown> = {}) => win({
    category: "club-position", positionRole: "coach", minBirthYear: undefined, maxBirthYear: undefined,
    requiredAccreditation: { minLevelKey: "level-2", minRank: 3, label: "Level 2" }, ...extra,
  } as unknown as Partial<NominationWindow>);
  const level = (rank: number, o: Record<string, unknown> = {}) => ({ status: "verified", kind: "coach", levelRank: rank, expiresOn: "2099-01-01", ...o }) as never;
  const adult = { personalInfo: { dateOfBirth: "1980-01-01" }, roles: [], blueCard: { cardNumber: "1", status: "Valid", expiryDate: "2099-01-01" } };

  it("warns when nominating and blocks at decision when the level isn't held", () => {
    const facts = { member: adult, credentials: [level(2)] };
    const n = evaluateEligibility(positionWin(), facts, "nominate");
    expect(n.eligible).toBe(true);
    expect(n.warnings.map((w) => w.code)).toContain("ACCREDITATION");
    expect(evaluateEligibility(positionWin(), facts, "decide").blocks.map((b) => b.code)).toContain("ACCREDITATION");
  });
  it("passes with a verified, in-date credential at or above the level", () => {
    expect(evaluateEligibility(positionWin(), { member: adult, credentials: [level(3)] }, "decide").eligible).toBe(true);
    expect(evaluateEligibility(positionWin(), { member: adult, credentials: [level(5, { expiresOn: "2020-01-01" })] }, "decide").eligible).toBe(false);
    expect(evaluateEligibility(positionWin(), { member: adult, credentials: [level(5, { status: "pending" })] }, "decide").eligible).toBe(false);
  });
  it("an approved exemption covers it", () => {
    expect(evaluateEligibility(positionWin(), { member: adult, credentials: [], accreditationExempt: true }, "decide").eligible).toBe(true);
  });
  it("checks safety requirements", () => {
    const w = positionWin({ requiredAccreditation: undefined, requiredSafety: ["first-aid"] });
    expect(evaluateEligibility(w, { member: adult, credentials: [] }, "decide").blocks.map((b) => b.code)).toContain("SAFETY_MISSING");
    const held = [{ status: "verified", kind: "safety", scheme: "first-aid", expiresOn: "2099-01-01" }] as never;
    expect(evaluateEligibility(w, { member: adult, credentials: held }, "decide").eligible).toBe(true);
  });
});
