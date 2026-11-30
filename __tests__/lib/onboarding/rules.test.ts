import { describe, expect, it } from "vitest";
import { adminRoleFor, countsOnly, defaultUsername, oneTimePassword, setupSteps, slugify, trafficLight, validateOnboard, type OnboardInput } from "@/lib/onboarding/rules";

const club: OnboardInput = { kind: "club", name: "Northside HC", id: "northside-hc", parentAssociationId: "bha", admin: { firstName: "Sam", lastName: "Lee", email: "sam@example.com" } };

describe("validateOnboard", () => {
  it("accepts a complete club and association", () => {
    expect(validateOnboard(club)).toEqual([]);
    expect(validateOnboard({ ...club, kind: "association", code: "NSA", parentAssociationId: undefined })).toEqual([]);
  });
  it("catches the common mistakes", () => {
    expect(validateOnboard({ ...club, name: " " })[0]).toMatch(/name/);
    expect(validateOnboard({ ...club, id: "Bad Id" })[0]).toMatch(/web address/);
    expect(validateOnboard({ ...club, id: "admin" })[0]).toMatch(/reserved/);
    expect(validateOnboard({ ...club, parentAssociationId: "" })[0]).toMatch(/association/);
    expect(validateOnboard({ ...club, kind: "association", parentAssociationId: undefined })[0]).toMatch(/code/);
    expect(validateOnboard({ ...club, primaryColor: "blue" })[0]).toMatch(/primary/);
    expect(validateOnboard({ ...club, logoUrl: "javascript:alert(1)" })[0]).toMatch(/logo/);
    expect(validateOnboard({ ...club, admin: { ...club.admin, email: "nope" } })[0]).toMatch(/email/);
    expect(validateOnboard({ ...club, admin: { ...club.admin, firstName: "" } })[0]).toMatch(/name/);
    expect(validateOnboard({ ...club, admin: { ...club.admin, username: "A B" } })[0]).toMatch(/username/);
  });
});

describe("helpers", () => {
  it("makes a web address from a name", () => {
    expect(slugify("St. Mary's & Co Hockey Club")).toBe("st-mary-s-and-co-hockey-club");
    expect(slugify("Café Hockey")).toBe("cafe-hockey");
  });
  it("picks the administrator role and a default username", () => {
    expect(adminRoleFor("club")).toBe("club-admin");
    expect(adminRoleFor("association")).toBe("association-admin");
    expect(defaultUsername("northside-hc")).toBe("northside-hc-admin");
  });
  it("makes a readable one-time password from random bytes", () => {
    const p = oneTimePassword(Uint8Array.from({ length: 14 }, (_, i) => i * 17));
    expect(p).toHaveLength(14);
    expect(p).toMatch(/^[a-zA-Z2-9]+$/);
    expect(p).not.toMatch(/[01OIl]/);
  });
});

describe("setup checklist", () => {
  const none = { hasLogo: false, adminSignedIn: false, positionsFilled: 0, hasFees: false, teams: 0, competitions: 0, members: 0, clubs: 0 };
  it("starts with only creation done", () => {
    const r = setupSteps("club", none);
    expect(r.done).toBe(1); expect(r.total).toBe(7);
  });
  it("uses the right last steps for each kind", () => {
    const c = setupSteps("club", { ...none, teams: 2, members: 10 });
    expect(c.steps.filter((s) => s.done).map((s) => s.key)).toEqual(["created", "teams", "members"]);
    const a = setupSteps("association", { ...none, clubs: 1, competitions: 1, hasLogo: true });
    expect(a.steps.filter((s) => s.done).map((s) => s.key)).toEqual(["created", "branding", "clubs", "competitions"]);
  });
});

describe("oversight", () => {
  const c = (severity: "high" | "medium" | "low", count: number) => ({ id: "x", title: "t", severity, count });
  it("gives red for a serious outstanding check, amber for others, green for none", () => {
    expect(trafficLight([c("high", 2), c("low", 0)])).toBe("red");
    expect(trafficLight([c("high", 0), c("medium", 3)])).toBe("amber");
    expect(trafficLight([c("high", 0), c("low", 0)])).toBe("green");
  });
  it("strips everything but counts", () => {
    const out = countsOnly([{ ...c("high", 1), issues: [{ name: "Jo Bloggs", memberId: "m1" }] } as never]);
    expect(JSON.stringify(out)).not.toContain("Jo Bloggs");
    expect(Object.keys(out[0]).sort()).toEqual(["count", "id", "severity", "title"]);
  });
});
