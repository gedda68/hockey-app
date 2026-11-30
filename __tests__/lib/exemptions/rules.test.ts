import { describe, it, expect } from "vitest";
import { validateRequest, transition, sniffMime, retainUntil, isInEffect, type Ctx } from "@/lib/exemptions/rules";

const ok = { statement: "I will be away for work", from: "2027-03-01", to: "2027-03-08" };
const ctx = (o: Partial<Ctx> = {}): Ctx => ({ actor: "rev1", isRequester: false, isReviewer: true, steps: [], reason: "medical", ...o });

describe("validateRequest", () => {
  it("requires evidence for medical, work/school and higher honours", () => {
    for (const reason of ["medical", "work-school", "higher-honours"]) {
      expect(validateRequest({ ...ok, reason, evidenceCount: 0 }).join()).toMatch(/evidence/);
      expect(validateRequest({ ...ok, reason, evidenceCount: 1 })).toEqual([]);
    }
  });
  it("needs only a statement for personal, holiday and other", () => {
    for (const reason of ["personal", "holiday", "other"]) expect(validateRequest({ ...ok, reason, evidenceCount: 0 })).toEqual([]);
    expect(validateRequest({ ...ok, reason: "personal", statement: "no", evidenceCount: 0 })[0]).toMatch(/statement/);
  });
  it("checks dates, reason and file count", () => {
    expect(validateRequest({ ...ok, reason: "x", evidenceCount: 0 })).toEqual(["Choose a reason"]);
    expect(validateRequest({ ...ok, reason: "personal", to: "2027-02-01", evidenceCount: 0 }).join()).toMatch(/before/);
    expect(validateRequest({ ...ok, reason: "personal", from: "", evidenceCount: 0 }).join()).toMatch(/dates/);
    expect(validateRequest({ ...ok, reason: "personal", evidenceCount: 6 }).join()).toMatch(/At most/);
  });
});

describe("transition", () => {
  it("approves directly for ordinary reasons", () => {
    expect(transition("requested", "approve", ctx())).toEqual({ ok: true, status: "approved" });
  });
  it("holiday needs a different second reviewer", () => {
    const first = transition("requested", "approve", ctx({ reason: "holiday" }));
    expect(first).toEqual({ ok: true, status: "awaiting-second" });
    const steps = [{ action: "approve", by: "rev1", at: "" }];
    expect(transition("awaiting-second", "second-accept", ctx({ reason: "holiday", steps }))).toMatchObject({ ok: false });
    expect(transition("awaiting-second", "second-accept", ctx({ reason: "holiday", steps, actor: "rev2" }))).toEqual({ ok: true, status: "approved" });
  });
  it("declining and appeals need a written reason", () => {
    expect(transition("requested", "decline", ctx())).toMatchObject({ ok: false });
    expect(transition("requested", "decline", ctx({ reasonText: "No proof" }))).toEqual({ ok: true, status: "declined" });
    expect(transition("declined", "appeal", ctx({ isRequester: true, isReviewer: false }))).toMatchObject({ ok: false });
    expect(transition("declined", "appeal", ctx({ isRequester: true, isReviewer: false, reasonText: "New certificate" }))).toEqual({ ok: true, status: "appealed" });
  });
  it("nobody decides their own request; only the requester withdraws or appeals", () => {
    expect(transition("requested", "approve", ctx({ isRequester: true }))).toMatchObject({ ok: false });
    expect(transition("requested", "withdraw", ctx())).toMatchObject({ ok: false });
    expect(transition("requested", "withdraw", ctx({ isRequester: true, isReviewer: false }))).toEqual({ ok: true, status: "withdrawn" });
  });
  it("the appeal goes to someone who did not decline", () => {
    const steps = [{ action: "decline", by: "rev1", at: "" }];
    const c = ctx({ steps, reasonText: "Upheld" });
    expect(transition("appealed", "uphold-appeal", c)).toMatchObject({ ok: false });
    expect(transition("appealed", "uphold-appeal", { ...c, actor: "rev3" })).toEqual({ ok: true, status: "appeal-upheld" });
  });
  it("decided requests can't be decided again", () => {
    expect(transition("approved", "approve", ctx())).toMatchObject({ ok: false });
    expect(isInEffect("approved")).toBe(true);
    expect(isInEffect("declined")).toBe(false);
  });
});

describe("evidence", () => {
  it("sniffs the real file type", () => {
    expect(sniffMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffMime(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]))).toBe("application/pdf");
    expect(sniffMime(new TextEncoder().encode("<html>"))).toBeNull();
  });
  it("retains for twelve months", () => {
    expect(retainUntil(new Date("2027-03-01T00:00:00Z")).slice(0, 10)).toBe("2028-03-01");
  });
});
