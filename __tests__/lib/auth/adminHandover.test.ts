import { describe, it, expect } from "vitest";
import {
  activeAdmins, applyHandoverAction, canStartHandover, checklistComplete, checklistDueOn, checklistOverdue, isLastAdmin, message, newChecklist, successorProblem, type AdminUser,
} from "@/lib/auth/adminHandover";
import type { OrgTree } from "@/lib/auth/accountRules";

const tree: OrgTree = { associationParent: { state: null, city: "state" }, clubAssociation: { chc: "city" } };
const admin = (userId: string, assoc = "city", extra: Partial<AdminUser> = {}): AdminUser => ({ userId, role: "association-admin", status: "active", associationId: assoc, clubId: null, ...extra });
const person = (role: string, userId: string, associationId: string | null, clubId: string | null = null) => ({ role, userId, associationId, clubId, kind: "user" as const });

describe("last administrator", () => {
  it("is true for the only active admin and false when there is cover", () => {
    const a = admin("a");
    expect(isLastAdmin([a], a)).toBe(true);
    expect(isLastAdmin([a, admin("b")], a)).toBe(false);
    expect(isLastAdmin([a, admin("b", "city", { status: "disabled" })], a)).toBe(true);
    expect(isLastAdmin([a, admin("c", "other")], a)).toBe(true);
  });
  it("only applies to administrator roles", () => {
    expect(isLastAdmin([], { userId: "x", role: "coach", status: "active" })).toBe(false);
  });
  it("lists active admins of the right organisation only", () => {
    expect(activeAdmins([admin("a"), admin("b", "state"), { userId: "c", role: "club-admin", clubId: "chc", status: "active" }], "association", "city").map((u) => u.userId)).toEqual(["a"]);
  });
});

describe("who may start a handover", () => {
  const out = admin("a");
  it("lets the outgoing admin start their own, no reason needed", () => {
    expect(canStartHandover(tree, person("association-admin", "a", "city"), "association", "city", out)).toEqual({ ok: true, forced: false });
  });
  it("lets the association above or a super admin force one, with a reason", () => {
    const parent = person("association-admin", "p", "state");
    expect(canStartHandover(tree, parent, "association", "city", out).ok).toBe(false);
    expect(canStartHandover(tree, parent, "association", "city", out, "Left the sport and cannot be reached")).toEqual({ ok: true, forced: true });
    expect(canStartHandover(tree, person("super-admin", "s", null), "association", "city", out, "x".repeat(25)).forced).toBe(true);
  });
  it("refuses anyone else, including a sibling or a lower-level admin", () => {
    expect(canStartHandover(tree, person("association-admin", "z", "other"), "association", "city", out, "x".repeat(30)).ok).toBe(false);
    expect(canStartHandover(tree, person("club-admin", "c", "city", "chc"), "association", "city", out, "x".repeat(30)).ok).toBe(false);
  });
  it("refuses when the named person isn't the admin", () => {
    expect(canStartHandover(tree, person("super-admin", "s", null), "association", "city", { ...out, role: "coach" }, "x".repeat(30)).ok).toBe(false);
  });
});

describe("successor", () => {
  const u = (o: Partial<AdminUser & { email: string }> = {}) => ({ userId: "n", role: "assoc-committee", status: "active", associationId: "city", clubId: null, email: "n@x.org", ...o });
  it("accepts an active login in the organisation with an email", () => expect(successorProblem(u(), "association", "city", "a")).toBeNull());
  it("rejects each problem", () => {
    expect(successorProblem(null, "association", "city", "a")).toMatch(/wasn't found/);
    expect(successorProblem(u({ userId: "a" }), "association", "city", "a")).toMatch(/different person/);
    expect(successorProblem(u({ role: "association-admin" }), "association", "city", "a")).toMatch(/already/);
    expect(successorProblem(u({ associationId: "other" }), "association", "city", "a")).toMatch(/in this organisation/);
    expect(successorProblem(u({ status: "disabled" }), "association", "city", "a")).toMatch(/can't sign in/);
    expect(successorProblem(u({ email: " " }), "association", "city", "a")).toMatch(/email/);
  });
  it("needs a club login for a club handover", () => {
    expect(successorProblem(u({ role: "club-committee", clubId: "chc", associationId: "city" }), "club", "chc", "a")).toBeNull();
    expect(successorProblem(u(), "club", "chc", "a")).toMatch(/in this organisation/);
  });
});

describe("state machine", () => {
  const h = { status: "awaiting_acceptance" as const, toUserId: "n", startedBy: "a" };
  it("only the successor accepts or declines", () => {
    expect(applyHandoverAction(h, "accept", { userId: "n", role: "x" }, false)).toEqual({ ok: true, status: "completed", switchesAccess: true });
    expect(applyHandoverAction(h, "accept", { userId: "a", role: "x" }, false).ok).toBe(false);
    expect(applyHandoverAction(h, "decline", { userId: "n", role: "x" }, false).status).toBe("declined");
    expect(applyHandoverAction(h, "decline", { userId: "s", role: "super-admin" }, true).ok).toBe(false);
  });
  it("the starter or an override cancels", () => {
    expect(applyHandoverAction(h, "cancel", { userId: "a", role: "x" }, false).status).toBe("cancelled");
    expect(applyHandoverAction(h, "cancel", { userId: "q", role: "x" }, false).ok).toBe(false);
    expect(applyHandoverAction(h, "cancel", { userId: "s", role: "super-admin" }, true).ok).toBe(true);
  });
  it("a settled handover can't be changed", () => {
    expect(applyHandoverAction({ ...h, status: "completed" as never }, "accept", { userId: "n", role: "x" }, false).ok).toBe(false);
  });
});

describe("checklist", () => {
  it("is due 14 days after the switch and overdue only when unfinished and late", () => {
    expect(checklistDueOn(new Date("2026-12-01T00:00:00Z"))).toBe("2026-12-15");
    const list = newChecklist();
    expect(checklistComplete(list)).toBe(false);
    const h = { status: "completed" as const, checklist: list, checklistDue: "2026-12-15" };
    expect(checklistOverdue(h, "2026-12-15")).toBe(false);
    expect(checklistOverdue(h, "2026-12-16")).toBe(true);
    expect(checklistOverdue({ ...h, checklist: list.map((c) => ({ ...c, done: true })) }, "2027-01-01")).toBe(false);
    expect(checklistOverdue({ ...h, status: "cancelled" as never }, "2027-01-01")).toBe(false);
  });
  it("words each event with names", () => {
    const h = { orgName: "City", fromName: "Ann", toName: "Bob", forced: false };
    expect(message(h, "asked")).toBe("Ann has asked you to take over as administrator of City.");
    expect(message(h, "accepted")).toMatch(/Bob is now administrator of City/);
  });
});
