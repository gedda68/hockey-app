/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles for Mongo documents */
import { describe, it, expect } from "vitest";
import {
  normaliseAccountState, canSignIn, canManageAccount, assignableRoles, actionsFor, nextState, reconcile,
  clampIdleMinutes, planOrgAdmins, orgRelation, type OrgTree,
} from "@/lib/auth/accountRules";

const tree: OrgTree = {
  associationParent: { nat: null, qld: "nat", bhl: "qld", other: null },
  clubAssociation: { chc: "bhl", wst: "bhl", far: "other" },
};
const sa = { role: "super-admin", userId: "s1", kind: "user" as const };
const natAdmin = { role: "association-admin", associationId: "nat", userId: "n1", kind: "user" as const };
const bhlAdmin = { role: "association-admin", associationId: "bhl", userId: "b1", kind: "user" as const };
const chcAdmin = { role: "club-admin", clubId: "chc", userId: "c1", kind: "user" as const };

describe("states", () => {
  it("maps old values", () => {
    expect(normaliseAccountState(undefined)).toBe("active");
    expect(normaliseAccountState("inactive")).toBe("disabled");
    expect(normaliseAccountState("suspended")).toBe("disabled");
    expect(normaliseAccountState("restricted")).toBe("restricted");
    expect(normaliseAccountState("deleted")).toBe("deleted");
  });
  it("restricted can sign in, disabled cannot", () => {
    expect(canSignIn("restricted")).toBe(true);
    expect(canSignIn("disabled")).toBe(false);
    expect(canSignIn("deleted")).toBe(false);
  });
  it("next state", () => {
    expect(nextState("disable", "active")).toBe("disabled");
    expect(nextState("restore", "deleted")).toBe("disabled");
    expect(nextState("unrestrict", "restricted")).toBe("active");
  });
});

describe("org relation", () => {
  it("association sees clubs and child associations beneath", () => {
    expect(orgRelation(tree, { associationId: "nat" }, { clubId: "chc" })).toBe("below");
    expect(orgRelation(tree, { associationId: "bhl" }, { associationId: "qld" })).toBe("outside");
    expect(orgRelation(tree, { associationId: "qld" }, { associationId: "bhl" })).toBe("below");
    expect(orgRelation(tree, { associationId: "bhl" }, { associationId: "bhl" })).toBe("same");
    expect(orgRelation(tree, { associationId: "bhl" }, { clubId: "far" })).toBe("outside");
  });
});

describe("canManageAccount", () => {
  it("super admin manages anyone but not themselves, nor the last super admin", () => {
    expect(canManageAccount(tree, sa, bhlAdmin).ok).toBe(true);
    expect(canManageAccount(tree, sa, sa, { action: "disable" }).ok).toBe(false);
    expect(canManageAccount(tree, sa, { role: "super-admin", userId: "s2", kind: "user" }, { action: "delete", lastSuperAdmin: true }).ok).toBe(false);
  });
  it("association admin manages lower organisations and club admins beneath", () => {
    expect(canManageAccount(tree, natAdmin, bhlAdmin).ok).toBe(true);
    expect(canManageAccount(tree, bhlAdmin, chcAdmin).ok).toBe(true);
    expect(canManageAccount(tree, bhlAdmin, { role: "coach", clubId: "chc" }).ok).toBe(true);
  });
  it("nobody manages upward, sideways or outside", () => {
    expect(canManageAccount(tree, bhlAdmin, natAdmin).ok).toBe(false);
    expect(canManageAccount(tree, chcAdmin, bhlAdmin).ok).toBe(false);
    expect(canManageAccount(tree, bhlAdmin, { role: "club-admin", clubId: "far" }).ok).toBe(false);
    expect(canManageAccount(tree, chcAdmin, { role: "club-admin", clubId: "wst" }).ok).toBe(false);
  });
  it("same organisation: only strictly lower rank", () => {
    expect(canManageAccount(tree, chcAdmin, { role: "coach", clubId: "chc", userId: "x", kind: "user" }).ok).toBe(true);
    expect(canManageAccount(tree, chcAdmin, { role: "club-admin", clubId: "chc", userId: "other", kind: "user" }).ok).toBe(false);
    expect(canManageAccount(tree, bhlAdmin, { role: "association-admin", associationId: "bhl", userId: "p", kind: "user" }).ok).toBe(false);
  });
  it("own login: only edit and password reset", () => {
    expect(canManageAccount(tree, chcAdmin, chcAdmin, { action: "reset-password" }).ok).toBe(true);
    expect(canManageAccount(tree, chcAdmin, chcAdmin, { action: "disable" }).ok).toBe(false);
  });
  it("non-admins manage nothing", () => {
    expect(canManageAccount(tree, { role: "coach", clubId: "chc" }, { role: "member", clubId: "chc" }).ok).toBe(false);
  });
});

describe("assignable roles & buttons", () => {
  const roles = ["super-admin", "association-admin", "club-admin", "coach", "member"];
  it("only below own rank", () => {
    expect(assignableRoles("club-admin", roles)).toEqual(["coach", "member"]);
    expect(assignableRoles("association-admin", roles)).toEqual(["club-admin", "coach", "member"]);
    expect(assignableRoles("super-admin", roles)).toEqual(roles);
  });
  it("deleted logins show no buttons", () => {
    const a = actionsFor(tree, chcAdmin, { role: "coach", clubId: "chc", state: "deleted" });
    expect(Object.values(a).some(Boolean)).toBe(false);
  });
});

describe("reconcile", () => {
  const member = (o: any) => ({ _id: o.id, memberId: o.mid, status: "active", personalInfo: { firstName: o.f, lastName: o.l, dateOfBirth: o.dob ?? "1990-01-01" }, contact: { primaryEmail: o.email }, clubId: "chc", auth: o.auth, ...(o.status ? { status: o.status } : {}) });
  const members = [
    member({ id: "1", mid: "M1", f: "Ann", l: "Lee", email: "ann@x.com" }),
    member({ id: "2", mid: "M2", f: "Bo", l: "Kid", email: "fam@x.com", dob: "2016-05-05" }),
    member({ id: "3", mid: "M3", f: "Cy", l: "One", email: "dup@x.com" }),
    member({ id: "4", mid: "M4", f: "Di", l: "Two", email: "dup@x.com" }),
    member({ id: "5", mid: "M5", f: "Ed", l: "Gone", email: "ed@x.com", status: "inactive", auth: { username: "egone" } }),
    member({ id: "6", mid: "M6", f: "Fay", l: "Both", email: "fay@x.com", auth: { username: "fboth" } }),
  ];
  const users = [
    { userId: "u1", username: "ann", email: "ann@x.com" },
    { userId: "u2", username: "dup", email: "dup@x.com" },
    { userId: "u3", username: "dev", email: "dev@x.com" },
    { userId: "u4", username: "fay", email: "fay@x.com", memberId: "6" },
    { userId: "u5", username: "gone", email: "g@x.com", status: "deleted" },
  ];
  const r = reconcile(users, members, { juniorLoginAge: 16, now: new Date("2026-12-08") });
  it("links unambiguous email, flags ambiguous, allows staff-only", () => {
    expect(r.linkable.map((x) => x.username)).toEqual(["ann"]);
    expect(r.ambiguous[0].candidates).toHaveLength(2);
    expect(r.staffOnly.map((x) => x.username)).toEqual(["dev"]);
  });
  it("juniors need a guardian, adults without a login are listed, leavers are not", () => {
    expect(r.needGuardian.map((x) => x.memberId)).toEqual(["M2"]);
    expect(r.membersWithoutLogin.map((x) => x.memberId).sort()).toEqual(["M1", "M3", "M4"]);
  });
  it("leavers with an active login and double logins are reported", () => {
    expect(r.leftStillActive.map((x) => x.username)).toEqual(["egone"]);
    expect(r.twoLogins[0]).toMatchObject({ memberId: "M6", userUsername: "fay" });
  });
});

describe("settings", () => {
  it("idle minutes are 1 to 240, default 30", () => {
    expect(clampIdleMinutes(undefined)).toBe(30);
    expect(clampIdleMinutes(0)).toBe(1);
    expect(clampIdleMinutes(500)).toBe(240);
    expect(clampIdleMinutes("30")).toBe(30);
  });
  it("plans an admin only where none exists, with unique usernames", () => {
    const plans = planOrgAdmins(
      [{ kind: "club", id: "chc", name: "Commercial HC", slug: "chc" }, { kind: "club", id: "x", name: "CHC" , slug: "chc"}, { kind: "association", id: "bhl", name: "Brisbane Hockey" }],
      new Set(["association:bhl"]), ["chc-admin"],
    );
    expect(plans.map((p) => p.username)).toEqual(["chc-admin-2", "chc-admin-3"]);
    expect(plans.every((p) => p.role === "club-admin")).toBe(true);
  });
});
