import { describe, it, expect } from "vitest";
import { applyAction, clock, dueAtFor, validateNew, messageFor, type Req, type Actor } from "@/lib/privacy/rules";

const T0 = "2026-12-01T00:00:00.000Z";
const base = (o: Partial<Req> = {}): Req => ({
  requestId: "pr-1", type: "access", status: "received", subjectMemberId: "m1", requesterRelation: "self", requesterUserId: "u-m1", channel: "portal",
  receivedAt: T0, dueAt: dueAtFor(T0), steps: [], createdAt: T0, updatedAt: T0, ...o,
});
const admin = (role = "club-admin", userId = "u-admin"): Actor => ({ userId, role, name: "Admin", memberId: "m-admin" });

describe("clock", () => {
  it("is 30 days, with an extension of 30 more", () => {
    expect(dueAtFor(T0).slice(0, 10)).toBe("2026-12-31");
    expect(dueAtFor(T0, true).slice(0, 10)).toBe("2027-01-30");
  });
  it("reports overdue, due soon and on track", () => {
    const r = base();
    expect(clock(r, new Date("2026-12-05")).state).toBe("on_track");
    expect(clock(r, new Date("2026-12-26")).state).toBe("due_soon");
    expect(clock(r, new Date("2027-01-02")).state).toBe("overdue");
    expect(clock({ ...r, status: "completed" }, new Date("2027-06-01")).state).toBe("closed");
  });
});

describe("validateNew", () => {
  it("needs a type and a subject", () => {
    expect(validateNew({}).length).toBeGreaterThan(0);
    expect(validateNew({ type: "access", subjectMemberId: "m1" })).toEqual([]);
  });
  it("needs detail for a correction", () => {
    expect(validateNew({ type: "correction", subjectMemberId: "m1" })).toHaveLength(1);
    expect(validateNew({ type: "correction", subjectMemberId: "m1", details: "My surname is spelt wrong" })).toEqual([]);
  });
});

describe("identity", () => {
  it("is confirmed by an administrator, with a note, and starts the work", () => {
    const r = applyAction(base(), "verify_identity", admin(), { method: "id_sighted", note: "Licence sighted at club" });
    expect(r.ok && r.patch.identityVerified && r.patch.status === "in_progress").toBe(true);
  });
  it("can't be confirmed by the person themselves", () => {
    const self: Actor = { userId: "u-m1", role: "club-admin", memberId: "m1" };
    const r = applyAction(base(), "verify_identity", self, { method: "id_sighted", note: "Looked at my own licence" });
    expect(r.ok).toBe(false);
  });
  it("needs a method and a note", () => {
    expect(applyAction(base(), "verify_identity", admin(), { method: "guess", note: "x".repeat(20) }).ok).toBe(false);
    expect(applyAction(base(), "verify_identity", admin(), { method: "id_sighted", note: "ok" }).ok).toBe(false);
  });
  it("blocks completing before identity is confirmed", () => {
    expect(applyAction(base({ type: "correction" }), "complete", admin(), { note: "Corrected the surname" }).ok).toBe(false);
  });
});

describe("extension", () => {
  it("is allowed once, with a reason, and tells the person", () => {
    const r = applyAction(base(), "extend", admin(), { reason: "Records are held at three clubs" }, new Date("2026-12-10"));
    expect(r.ok && r.notify === "extended" && r.patch.dueAt?.slice(0, 10) === "2027-01-30").toBe(true);
    const again = applyAction(base({ extended: true }), "extend", admin(), { reason: "Still working on it please" });
    expect(again.ok).toBe(false);
  });
  it("can't rescue an overdue request", () => {
    expect(applyAction(base(), "extend", admin(), { reason: "More time is needed here" }, new Date("2027-03-01")).ok).toBe(false);
  });
});

describe("erasure approval", () => {
  const er = (o: Partial<Req> = {}) => base({ type: "erasure", identityVerified: true, status: "in_progress", ...o });
  it("needs identity before it is prepared", () => {
    expect(applyAction(er({ identityVerified: false }), "prepare_erasure", admin()).ok).toBe(false);
  });
  it("is prepared by one administrator and approved by a different association-level one", () => {
    const prep = applyAction(er(), "prepare_erasure", admin("club-admin", "u-a"));
    expect(prep.ok && prep.patch.preparedBy === "u-a" && prep.patch.status === "awaiting_approval").toBe(true);
    const waiting = er({ status: "awaiting_approval", preparedBy: "u-a" });
    expect(applyAction(waiting, "approve_erasure", admin("association-admin", "u-a")).ok).toBe(false);
    expect(applyAction(waiting, "approve_erasure", admin("club-admin", "u-b")).ok).toBe(false);
    const ok = applyAction(waiting, "approve_erasure", admin("association-admin", "u-b"));
    expect(ok.ok && ok.execute === "erasure" && ok.patch.status === "completed").toBe(true);
  });
  it("can't be approved by the person whose data it is", () => {
    const waiting = er({ status: "awaiting_approval", preparedBy: "u-a" });
    expect(applyAction(waiting, "approve_erasure", { userId: "u-m1", role: "super-admin", memberId: "m1" }).ok).toBe(false);
  });
});

describe("refusal and withdrawal", () => {
  it("needs a ground and a plain reason, and the message carries the complaint route", () => {
    expect(applyAction(base(), "refuse", admin(), { ground: "nope", reason: "x".repeat(20) }).ok).toBe(false);
    expect(applyAction(base(), "refuse", admin(), { ground: "legal_obligation", reason: "short" }).ok).toBe(false);
    const r = applyAction(base(), "refuse", admin(), { ground: "legal_obligation", reason: "Payment records must be kept for seven years" });
    expect(r.ok && r.patch.status === "refused").toBe(true);
    if (r.ok) {
      const m = messageFor("refused", { type: "erasure", dueAt: T0, refusal: r.patch.refusal });
      expect(m.message).toMatch(/oaic\.gov\.au/);
      expect(m.message).toMatch(/required by law/);
    }
  });
  it("lets the person withdraw but not someone else's member", () => {
    expect(applyAction(base(), "withdraw", { userId: "u-m1", role: "member", memberId: "m1" }).ok).toBe(true);
    expect(applyAction(base(), "withdraw", { userId: "u-x", role: "member", memberId: "m9" }).ok).toBe(false);
  });
  it("closed requests can't change", () => {
    expect(applyAction(base({ status: "completed" }), "refuse", admin(), { ground: "legal_claims", reason: "x".repeat(20) }).ok).toBe(false);
  });
  it("members can't work requests", () => {
    expect(applyAction(base(), "verify_identity", { userId: "u", role: "member" }, { method: "id_sighted", note: "x".repeat(20) }).ok).toBe(false);
  });
});
