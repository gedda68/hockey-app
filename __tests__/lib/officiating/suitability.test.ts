import { describe, it, expect } from "vitest";
import { evaluateSuitability, resolveRequirement, groupOf, overrideReasonOk } from "@/lib/officiating/suitability";
import { DEFAULT_LADDER, type CredentialLike } from "@/lib/credentials/rules";

const now = new Date("2027-03-01T00:00:00Z");
const cred = (o: Partial<CredentialLike>): CredentialLike => ({ status: "verified", kind: "umpire", levelRank: 3, expiresOn: "2030-01-01", ...o });
const adultWithCard = { personalInfo: { dateOfBirth: "1985-01-01" }, roles: [], blueCard: { cardNumber: "1", status: "Valid", expiryDate: "2099-01-01" } };

describe("resolveRequirement", () => {
  const rules = [
    { minLevelKey: "level-1" },
    { matchLevel: "finals", minLevelKey: "level-2" },
    { seasonCompetitionId: "div-a", minLevelKey: "level-2" },
    { seasonCompetitionId: "div-a", matchLevel: "finals", minLevelKey: "level-3" },
    { umpireGroup: "technical", minLevelKey: "club" },
  ];
  it("picks the most specific rule", () => {
    expect(resolveRequirement(rules, { umpireType: "Match Umpire 1" }, DEFAULT_LADDER).minRank).toBe(2);
    expect(resolveRequirement(rules, { umpireType: "Match Umpire 1", matchLevel: "finals" }, DEFAULT_LADDER).minRank).toBe(3);
    expect(resolveRequirement(rules, { umpireType: "Match Umpire 1", seasonCompetitionId: "div-a" }, DEFAULT_LADDER).minRank).toBe(3);
    expect(resolveRequirement(rules, { umpireType: "Match Umpire 1", seasonCompetitionId: "div-a", matchLevel: "finals" }, DEFAULT_LADDER).minRank).toBe(4);
  });
  it("has no requirement when no rule matches", () => {
    expect(resolveRequirement([], { umpireType: "Umpire" }, DEFAULT_LADDER).minRank).toBe(0);
  });
  it("tells technical officials from umpires", () => {
    expect(groupOf("Technical Official")).toBe("technical");
    expect(groupOf("Match Umpire 2")).toBe("umpire");
    expect(resolveRequirement(rules, { umpireType: "Scorer" }, DEFAULT_LADDER).minRank).toBe(1);
  });
});

describe("evaluateSuitability", () => {
  it("suitable when the level is met", () => {
    expect(evaluateSuitability({ minRank: 3, credentials: [cred({})], member: adultWithCard, now }).verdict).toBe("suitable");
  });
  it("blocks a level that is too low", () => {
    const r = evaluateSuitability({ minRank: 4, requiredLabel: "Level 3", credentials: [cred({})], member: adultWithCard, now });
    expect(r.verdict).toBe("blocked");
    expect(r.issues[0].code).toBe("LEVEL_TOO_LOW");
  });
  it("blocks an expired credential that would have been enough", () => {
    const r = evaluateSuitability({ minRank: 3, credentials: [cred({ expiresOn: "2026-06-01" })], member: adultWithCard, now });
    expect(r.issues[0].code).toBe("CREDENTIAL_EXPIRED");
    expect(r.verdict).toBe("blocked");
  });
  it("only warns when nothing has been verified yet", () => {
    const r = evaluateSuitability({ minRank: 3, credentials: [cred({ status: "pending" })], member: adultWithCard, now });
    expect(r.verdict).toBe("warning");
    expect(r.issues[0].code).toBe("NO_VERIFIED_LEVEL");
  });
  it("warns about a missing blue card", () => {
    const r = evaluateSuitability({ minRank: 0, credentials: [], member: { personalInfo: { dateOfBirth: "1985-01-01" }, roles: [] }, now });
    expect(r.verdict).toBe("warning");
    expect(r.issues[0].code).toBe("BLUE_CARD_MISSING");
  });
  it("needs a real reason to override", () => {
    expect(overrideReasonOk("short")).toBe(false);
    expect(overrideReasonOk("Coordinator-approved trial appointment")).toBe(true);
  });
});
