import { describe, it, expect } from "vitest";
import { validateImpose, inForce, activeFor, covers, transition, describe as describeSuspension } from "@/lib/suspensions/rules";
import { evaluateSuitability } from "@/lib/officiating/suitability";

const s = (o: Record<string, unknown> = {}) => ({ status: "active", from: "2027-03-01", to: "2027-03-31", appliesTo: ["playing"], ...o }) as never;
const day = (d: string) => new Date(`${d}T12:00:00Z`);

describe("validateImpose", () => {
  const ok = { memberId: "m1", appliesTo: ["playing"], from: "2027-03-01", to: "2027-03-31", reason: "Tribunal outcome, 3 matches" };
  it("accepts a complete decision", () => expect(validateImpose(ok)).toEqual([]));
  it("needs member, activity, start date and a reason", () => {
    expect(validateImpose({}).length).toBe(4);
    expect(validateImpose({ ...ok, appliesTo: ["dancing"] }).join()).toMatch(/covers/);
    expect(validateImpose({ ...ok, reason: "bad" }).join()).toMatch(/reason/);
    expect(validateImpose({ ...ok, to: "2027-02-01" }).join()).toMatch(/before/);
  });
});

describe("inForce", () => {
  it("is in force from the first to the last day, inclusive", () => {
    expect(inForce(s(), day("2027-02-28"))).toBe(false);
    expect(inForce(s(), day("2027-03-01"))).toBe(true);
    expect(inForce(s(), day("2027-03-31"))).toBe(true);
    expect(inForce(s(), day("2027-04-01"))).toBe(false);
  });
  it("runs until lifted when there is no end date, and stops when lifted", () => {
    expect(inForce(s({ to: undefined }), day("2030-01-01"))).toBe(true);
    expect(inForce(s({ status: "lifted" }), day("2027-03-10"))).toBe(false);
  });
  it("only covers the activities it names", () => {
    expect(covers(s(), "playing")).toBe(true);
    expect(covers(s(), "officiating")).toBe(false);
    expect(activeFor([s(), s({ appliesTo: ["officiating"] })], "officiating", day("2027-03-10")).length).toBe(1);
    expect(describeSuspension(s({ to: undefined }))).toMatch(/until lifted/);
  });
});

describe("lift and amend", () => {
  it("needs a reason and can't be done by the member concerned", () => {
    expect(transition("active", "lift", { isSubject: false, reason: "Served in full" })).toEqual({ ok: true });
    expect(transition("active", "lift", { isSubject: false, reason: "no" })).toMatchObject({ ok: false });
    expect(transition("active", "lift", { isSubject: true, reason: "Served in full" })).toMatchObject({ ok: false });
    expect(transition("lifted", "lift", { isSubject: false, reason: "Served in full" })).toMatchObject({ ok: false });
    expect(transition("active", "amend", { isSubject: false, reason: "Appeal reduced it", to: "2027-01-01", from: "2027-03-01" })).toMatchObject({ ok: false });
  });
});

describe("umpire suitability", () => {
  it("blocks a suspended official", () => {
    const r = evaluateSuitability({ minRank: 0, credentials: [], suspended: true, now: day("2027-03-10") });
    expect(r.verdict).toBe("blocked");
    expect(r.issues[0].code).toBe("SUSPENDED");
  });
});
