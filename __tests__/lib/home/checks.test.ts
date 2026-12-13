import { describe, expect, it } from "vitest";
import { memberChecks } from "@/lib/home/checks";

const NOW = new Date("2026-12-14T00:00:00Z");
const adult = (o: Record<string, unknown> = {}) => ({ memberId: "m1", personalInfo: { dateOfBirth: "1985-01-01" }, roles: ["role-coach"], membership: { status: "active" }, blueCard: { status: "Valid", cardNumber: "123", expiryDate: "2028-01-01" }, ...o });

describe("memberChecks", () => {
  it("is quiet when everything is in order", () => expect(memberChecks(adult(), { hasRegistration: true, now: NOW })).toEqual([]));
  it("is quiet for someone with no member record", () => expect(memberChecks(null, { hasRegistration: false })).toEqual([]));
  it("flags a missing blue card for a coach, but not for a player", () => {
    expect(memberChecks(adult({ blueCard: undefined }), { hasRegistration: true, now: NOW })[0]).toMatchObject({ key: "blue-card", level: "urgent", title: "Your blue card isn't recorded" });
    expect(memberChecks(adult({ roles: ["role-player"], blueCard: undefined }), { hasRegistration: true, now: NOW })).toEqual([]);
  });
  it("warns before a blue card expires and when it already has", () => {
    expect(memberChecks(adult({ blueCard: { status: "Valid", cardNumber: "1", expiryDate: "2027-01-10" } }), { hasRegistration: true, now: NOW })[0]).toMatchObject({ level: "soon", title: "Your blue card expires in 27 days" });
    expect(memberChecks(adult({ blueCard: { status: "Valid", cardNumber: "1", expiryDate: "2026-10-01" } }), { hasRegistration: true, now: NOW })[0]).toMatchObject({ level: "urgent", title: "Your blue card has expired" });
  });
  it("notes a pending application", () => {
    expect(memberChecks(adult({ blueCard: { status: "Applied (pending)" } }), { hasRegistration: true, now: NOW })[0].title).toBe("Your blue card application is pending");
  });
  it("flags an unpaid membership unless a registration covers it", () => {
    const unpaid = adult({ membership: { status: "lapsed" } });
    expect(memberChecks(unpaid, { hasRegistration: false, now: NOW })[0]).toMatchObject({ key: "membership", title: "Your 2026 membership isn't paid" });
    expect(memberChecks(unpaid, { hasRegistration: true, now: NOW })).toEqual([]);
  });
});
