import { describe, it, expect } from "vitest";
import { canPrefillFromMember } from "@/lib/registration/prefillAccess";

const member = { memberId: "m1", contact: { primaryEmail: "Jo@Example.com" } };

describe("canPrefillFromMember", () => {
  it("refuses signed-out callers", () => {
    expect(canPrefillFromMember(null, member)).toBe(false);
    expect(canPrefillFromMember(undefined, member)).toBe(false);
  });
  it("refuses a different signed-in user", () => {
    expect(canPrefillFromMember({ memberId: "m2", email: "other@example.com" }, member)).toBe(false);
  });
  it("allows the owner by member id or by email (case-insensitive)", () => {
    expect(canPrefillFromMember({ memberId: "m1", email: "x@y.z" }, member)).toBe(true);
    expect(canPrefillFromMember({ email: " jo@example.com " }, member)).toBe(true);
  });
  it("does not match two empty emails", () => {
    expect(canPrefillFromMember({ email: "" }, { memberId: "m9" })).toBe(false);
  });
});
