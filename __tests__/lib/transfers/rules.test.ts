import { describe, it, expect } from "vitest";
import { applyAction, pendingClearances, releaseDue, validateNew, windowProblem, type Actor, type Transfer } from "@/lib/transfers/rules";

const T0 = "2026-12-01T00:00:00.000Z";
const t = (o: Partial<Transfer> = {}): Transfer => ({ transferId: "t", memberId: "m", fromClubId: "a", toClubId: "b", requiresClearance: false, status: "requested", requestedBy: "u-m", steps: [], createdAt: T0, updatedAt: T0, ...o });
const who = (o: Partial<Actor> = {}): Actor => ({ userId: "u", isRequester: false, isDestination: false, isSource: false, isAssociation: false, isSubject: false, ...o });
const NOW = new Date("2026-12-05T00:00:00Z");

describe("window and validation", () => {
  it("uses transfer dates, else registration dates, else no limit", () => {
    expect(windowProblem({}, NOW)).toBeNull();
    expect(windowProblem({ regOpen: "2027-01-01", regClose: "2027-03-01" }, NOW)).toMatch(/opens/);
    expect(windowProblem({ transferOpen: "2026-11-01", transferClose: "2026-12-01", regOpen: "2026-01-01", regClose: "2027-01-01" }, NOW)).toMatch(/closed/);
    expect(windowProblem({ transferOpen: "2026-11-01", transferClose: "2026-12-31" }, NOW)).toBeNull();
  });
  it("needs a player, a new club, and a different one", () => {
    expect(validateNew({ memberId: "m", toClubId: "b" }, "a")).toEqual([]);
    expect(validateNew({ memberId: "m", toClubId: "a" }, "a")[0]).toMatch(/already/);
    expect(validateNew({ memberId: "m", toClubId: "b" }, undefined)[0]).toMatch(/isn't currently/);
  });
});

describe("the happy path", () => {
  it("completes without clearance after the new club accepts and the old club releases", () => {
    const a = applyAction(t(), "accept", who({ isDestination: true }), {}, NOW);
    expect(a.ok && a.patch.status === "awaiting_release").toBe(true);
    if (!a.ok) return;
    const r = applyAction(t({ ...a.patch, status: "awaiting_release" }), "release", who({ isSource: true }), {}, NOW);
    expect(r.ok && r.patch.status === "completed" && r.effect === "move").toBe(true);
  });
  it("goes to the association when clearance is required", () => {
    const r = applyAction(t({ status: "awaiting_release", requiresClearance: true, clearanceAssociations: ["A1"], clearedBy: [] }), "release", who({ isSource: true }), {}, NOW);
    expect(r.ok && r.patch.status === "awaiting_clearance" && !r.effect).toBe(true);
    const c = applyAction(t({ status: "awaiting_clearance", requiresClearance: true, clearanceAssociations: ["A1"], clearedBy: [] }), "clear", who({ isAssociation: true, clearsFor: ["A1"] }), {}, NOW);
    expect(c.ok && c.patch.status === "completed" && c.effect === "move").toBe(true);
  });
});

describe("who may do what", () => {
  it("each side can only act on its own step", () => {
    expect(applyAction(t(), "accept", who({ isSource: true }), {}, NOW).ok).toBe(false);
    expect(applyAction(t({ status: "awaiting_release" }), "release", who({ isDestination: true }), {}, NOW).ok).toBe(false);
    expect(applyAction(t({ status: "awaiting_clearance", clearanceAssociations: ["A1"] }), "clear", who({ isSource: true }), {}, NOW).ok).toBe(false);
  });
  it("the player can't act on their own transfer except to withdraw", () => {
    expect(applyAction(t(), "accept", who({ isDestination: true, isSubject: true }), {}, NOW).ok).toBe(false);
    expect(applyAction(t(), "withdraw", who({ isRequester: true, isSubject: true }), {}, NOW).ok).toBe(true);
    expect(applyAction(t(), "withdraw", who(), {}, NOW).ok).toBe(false);
  });
  it("a finished transfer can't change", () => {
    expect(applyAction(t({ status: "completed" }), "withdraw", who({ isRequester: true }), {}, NOW).ok).toBe(false);
  });
});

describe("refusal, override and deemed release", () => {
  const waiting = t({ status: "awaiting_release", releaseWaitingSince: T0 });
  it("a refusal needs a ground and detail", () => {
    expect(applyAction(waiting, "refuse_release", who({ isSource: true }), { ground: "unpaid_fees", note: "short" }, NOW).ok).toBe(false);
    expect(applyAction(waiting, "refuse_release", who({ isSource: true }), { ground: "nope", note: "x".repeat(25) }, NOW).ok).toBe(false);
    const r = applyAction(waiting, "refuse_release", who({ isSource: true }), { ground: "unpaid_fees", note: "Owes 2026 registration fee" }, NOW);
    expect(r.ok && r.patch.refusal?.ground === "unpaid_fees").toBe(true);
  });
  it("the association can overrule a refusal with reasons", () => {
    const refused = t({ ...waiting, refusal: { ground: "other", detail: "x" } });
    expect(applyAction(refused, "override_release", who({ isAssociation: true }), { note: "short" }, NOW).ok).toBe(false);
    expect(applyAction(refused, "override_release", who({ isSource: true }), { note: "x".repeat(40) }, NOW).ok).toBe(false);
    expect(applyAction(refused, "override_release", who({ isAssociation: true }), { note: "x".repeat(40) }, NOW).ok).toBe(true);
    expect(applyAction(waiting, "override_release", who({ isAssociation: true }), { note: "x".repeat(40) }, NOW).ok).toBe(false);
  });
  it("an unanswered release is deemed given after 14 days, but not over a refusal", () => {
    expect(releaseDue(waiting, new Date("2026-12-10T00:00:00Z"))).toBe(false);
    expect(releaseDue(waiting, new Date("2026-12-16T00:00:00Z"))).toBe(true);
    const later = new Date("2026-12-16T00:00:00Z");
    expect(applyAction(waiting, "deem_release", who({ isDestination: true }), {}, NOW).ok).toBe(false);
    expect(applyAction(waiting, "deem_release", who({ isDestination: true }), {}, later).ok).toBe(true);
    expect(applyAction({ ...waiting, refusal: { ground: "other", detail: "x" } }, "deem_release", who({ isAssociation: true }), {}, later).ok).toBe(false);
  });
});

describe("fees owing", () => {
  const waiting = t({ status: "awaiting_release", releaseWaitingSince: T0 });
  it("block every approval until settled", () => {
    const owing = { owingCents: 12500, owingTo: "Old Club" };
    const r = applyAction(waiting, "release", who({ isSource: true }), owing, NOW);
    expect(!r.ok && r.error).toMatch(/\$125\.00.*Old Club.*paid or waived/);
    expect(applyAction({ ...waiting, refusal: { ground: "other", detail: "x" } }, "override_release", who({ isAssociation: true }), { ...owing, note: "x".repeat(40) }, NOW).ok).toBe(false);
    expect(applyAction(t({ status: "awaiting_clearance", clearanceAssociations: ["A1"], clearedBy: [] }), "clear", who({ isAssociation: true, clearsFor: ["A1"] }), owing, NOW).ok).toBe(false);
    expect(applyAction(waiting, "release", who({ isSource: true }), { owingCents: 0 }, NOW).ok).toBe(true);
  });
  it("doesn't stop a refusal, a withdrawal or the new club accepting", () => {
    expect(applyAction(waiting, "refuse_release", who({ isSource: true }), { ground: "unpaid_fees", note: "Owes the 2026 registration fee", owingCents: 500 }, NOW).ok).toBe(true);
    expect(applyAction(t(), "accept", who({ isDestination: true }), { owingCents: 500 }, NOW).ok).toBe(true);
    expect(applyAction(t(), "withdraw", who({ isRequester: true }), { owingCents: 500 }, NOW).ok).toBe(true);
  });
});

describe("two associations", () => {
  const two = t({ status: "awaiting_clearance", requiresClearance: true, clearanceAssociations: ["A1", "A2"], clearedBy: [] });
  it("each association clears for itself and the move waits for both", () => {
    const first = applyAction(two, "clear", who({ isAssociation: true, clearsFor: ["A1"] }), {}, NOW);
    expect(first.ok && first.patch.status === undefined && first.patch.clearedBy?.join() === "A1" && !first.effect).toBe(true);
    if (!first.ok) return;
    const after = { ...two, ...first.patch } as Transfer;
    expect(pendingClearances(after)).toEqual(["A2"]);
    expect(applyAction(after, "clear", who({ isAssociation: true, clearsFor: ["A1"] }), {}, NOW).ok).toBe(false);
    const second = applyAction(after, "clear", who({ isAssociation: true, clearsFor: ["A2"] }), {}, NOW);
    expect(second.ok && second.patch.status === "completed" && second.effect === "move").toBe(true);
  });
  it("an association that doesn't require clearance can't clear, and none required means straight to completion", () => {
    expect(applyAction(two, "clear", who({ isAssociation: true, clearsFor: ["A3"] }), {}, NOW).ok).toBe(false);
    const rel = applyAction(t({ status: "awaiting_release", requiresClearance: false, clearanceAssociations: [], clearedBy: [] }), "release", who({ isSource: true }), {}, NOW);
    expect(rel.ok && rel.patch.status === "completed").toBe(true);
  });
});
