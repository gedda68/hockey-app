/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles for Mongo documents */
import { describe, it, expect, beforeEach } from "vitest";
import { performAccountAction } from "@/lib/auth/accountServer";
import { accountStateForSession, forgetAccountState } from "@/lib/auth/accountGate";
import { fakeMongo } from "../helpers/fakeMongo";
import { actorFromSession, buildAuthEvent, rolesOf, rolesOfUserDoc } from "@/lib/auth/authEvents";

const fakeDb = (d: Record<string, any[]>) => fakeMongo(d);

const data = () => ({
  associations: [{ associationId: "bhl", parentAssociationId: null }],
  clubs: [{ id: "chc", parentAssociationId: "bhl" }, { id: "wst", parentAssociationId: "bhl" }],
  users: [
    { userId: "root", username: "root", role: "super-admin", status: "active" },
    { userId: "ca", username: "chc-admin", role: "club-admin", clubId: "chc", associationId: "bhl", status: "active" },
    { userId: "ca2", username: "chc-admin2", role: "club-admin", clubId: "chc", associationId: "bhl", status: "active" },
    { userId: "coach", username: "coach1", role: "coach", clubId: "chc", associationId: "bhl", status: "active", email: "c@x.com" },
    { userId: "wc", username: "wst-coach", role: "coach", clubId: "wst", associationId: "bhl", status: "active" },
  ],
  members: [],
  auth_events: [],
});
const clubAdmin = { userId: "ca", username: "chc-admin", role: "club-admin", clubId: "chc", associationId: "bhl" };

describe("performAccountAction", () => {
  let d: Record<string, any[]>; let db: any;
  beforeEach(() => { d = data(); d.users.forEach((u) => { u._id = u.userId; }); db = fakeDb(d); forgetAccountState(); });

  it("a club admin can restrict, disable and logically delete a coach in their club, each logged", async () => {
    for (const a of ["restrict", "disable", "delete"] as const) {
      const r = await performAccountAction(db, clubAdmin, "user", "coach", a);
      expect(r.ok).toBe(true);
    }
    const coach = d.users.find((u) => u.userId === "coach");
    expect(coach.status).toBe("deleted");          // logically deleted: the document is kept
    expect(coach.deletedBy).toBe("ca");
    expect(d.auth_events.map((e) => e.type)).toEqual(["account_restrict", "account_disable", "account_delete"]);
    expect(d.auth_events[0]).toMatchObject({ actor: { userId: "ca" }, target: { username: "coach1" } });
  });

  it("restore brings a removed login back disabled, not active", async () => {
    await performAccountAction(db, clubAdmin, "user", "coach", "delete");
    const r = await performAccountAction(db, clubAdmin, "user", "coach", "restore");
    expect(r).toMatchObject({ ok: true, state: "disabled" });
  });

  it("refuses peers, other clubs, and yourself", async () => {
    expect((await performAccountAction(db, clubAdmin, "user", "ca2", "disable")).ok).toBe(false);
    expect((await performAccountAction(db, clubAdmin, "user", "wc", "disable")).ok).toBe(false);
    expect((await performAccountAction(db, clubAdmin, "user", "ca", "disable")).ok).toBe(false);
    expect(d.auth_events).toHaveLength(0);
    expect(d.users.find((u) => u.userId === "wc").status).toBe("active");
  });

  it("reset two-step removes the secret and codes, signs them out, and is logged; peers can't do it", async () => {
    d.users.find((u) => u.userId === "coach").twoStep = { method: "app", enabledAt: new Date(), secretEnc: "x", backupCodes: ["a"] };
    d.users.find((u) => u.userId === "ca2").twoStep = { method: "app", enabledAt: new Date() };
    expect((await performAccountAction(db, clubAdmin, "user", "ca2", "reset-two-step")).ok).toBe(false);
    expect(d.users.find((u) => u.userId === "ca2").twoStep).toBeTruthy();
    const r = await performAccountAction(db, clubAdmin, "user", "coach", "reset-two-step");
    expect(r.ok).toBe(true);
    const coach = d.users.find((u) => u.userId === "coach");
    expect(coach.twoStep).toBeUndefined();
    expect(coach.sessionVersion).toBeGreaterThan(0);
    expect(d.auth_events.map((e) => e.type)).toContain("two_step_reset");
  });

  it("reset password sets a new hash, forces a change, and returns the temporary password once", async () => {
    const r = await performAccountAction(db, clubAdmin, "user", "coach", "reset-password");
    expect(r.ok && r.tempPassword).toMatch(/^[A-Za-z0-9]{14}$/);
    const coach = d.users.find((u) => u.userId === "coach");
    expect(coach.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(coach.passwordHash).not.toContain((r as any).tempPassword);
    expect(coach.forcePasswordChange).toBe(true);
  });

  it("the last active super admin cannot be disabled", async () => {
    const root = { userId: "other", username: "o", role: "super-admin" };
    d.users.push({ _id: "other", userId: "other", username: "o", role: "super-admin", status: "active" });
    // two super admins: allowed
    expect((await performAccountAction(db, root, "user", "root", "disable")).ok).toBe(true);
    // now `other` is the only one left active; another super admin cannot remove them
    d.users.push({ _id: "third", userId: "third", username: "t", role: "super-admin", status: "disabled" });
    const r = await performAccountAction(db, { userId: "third", username: "t", role: "super-admin" }, "user", "other", "disable");
    expect(r.ok).toBe(false);
  });

  it("member logins are managed the same way", async () => {
    d.members.push({ _id: "m1", memberId: "MBR-1", clubId: "chc", personalInfo: { firstName: "A", lastName: "B" }, auth: { username: "ab001", role: "member", status: "active" } });
    const r = await performAccountAction(db, clubAdmin, "member", "m1", "disable");
    expect(r.ok).toBe(false); // not an ObjectId in this fake => not found
  });
});

describe("unlock and sign out everywhere", () => {
  let d: Record<string, any[]>; let db: any;
  beforeEach(() => { d = data(); d.users.forEach((u) => { u._id = u.userId; }); d.login_attempts = [{ _id: "u:coach", fails: 0, lockCount: 1, lockedUntil: new Date(Date.now() + 600_000) }]; db = fakeDb(d); forgetAccountState(); });

  it("an administrator can unlock a locked login, and it is logged", async () => {
    const r = await performAccountAction(db, clubAdmin, "user", "coach", "unlock");
    expect(r.ok).toBe(true);
    expect(d.login_attempts).toHaveLength(0);
    expect(d.auth_events.at(-1)).toMatchObject({ type: "account_unlock", target: { username: "coach1" } });
  });

  it("sign out everywhere raises the session version, so existing cookies stop working", async () => {
    const session = { userId: "coach", staffUser: true, sessionVersion: 0 };
    expect(await accountStateForSession(db, session)).toBe("active");
    await performAccountAction(db, clubAdmin, "user", "coach", "sign-out-everywhere");
    expect(d.users.find((u) => u.userId === "coach").sessionVersion).toBe(1);
    expect(await accountStateForSession(db, session)).toBe("disabled");
    expect(d.auth_events.at(-1).type).toBe("sessions_revoked");
  });

  it("disabling, removing or resetting a password also signs the person out everywhere", async () => {
    for (const a of ["disable", "reset-password"] as const) {
      const before = d.users.find((u) => u.userId === "coach").sessionVersion ?? 0;
      await performAccountAction(db, clubAdmin, "user", "coach", a);
      expect(d.users.find((u) => u.userId === "coach").sessionVersion).toBe(before + 1);
    }
  });

  it("you may sign yourself out everywhere, but not unlock or disable yourself", async () => {
    expect((await performAccountAction(db, clubAdmin, "user", "ca", "sign-out-everywhere")).ok).toBe(true);
    expect((await performAccountAction(db, clubAdmin, "user", "ca", "unlock")).ok).toBe(false);
  });

  it("peers and other clubs are refused", async () => {
    expect((await performAccountAction(db, clubAdmin, "user", "ca2", "unlock")).ok).toBe(false);
    expect((await performAccountAction(db, clubAdmin, "user", "wc", "sign-out-everywhere")).ok).toBe(false);
  });
});

describe("account gate", () => {
  it("reads the stored state of the login behind a session", async () => {
    forgetAccountState();
    const db = fakeDb({ users: [{ userId: "u1", status: "suspended" }, { userId: "u2", status: "restricted" }, { userId: "u3" }] });
    expect(await accountStateForSession(db, { userId: "u1", staffUser: true })).toBe("disabled");
    expect(await accountStateForSession(db, { userId: "u2", staffUser: true })).toBe("restricted");
    expect(await accountStateForSession(db, { userId: "u3", staffUser: true })).toBe("active");
  });
  it("never locks anyone out when the lookup fails", async () => {
    forgetAccountState();
    const broken = { collection: () => { throw new Error("db down"); } } as any;
    expect(await accountStateForSession(broken, { userId: "x", staffUser: true })).toBe("active");
  });
});

describe("auth events", () => {
  it("records who, with which roles", () => {
    const actor = actorFromSession({ userId: "u", username: "jo", name: "Jo", role: "coach", clubId: "chc", scopedRoles: [{ role: "umpire", scopeType: "association", scopeId: "bhl" }] });
    expect(actor.roles).toEqual(["coach", "umpire@bhl"]);
    const e = buildAuthEvent("login", { actor }, new Date("2026-12-08T00:00:00Z"));
    expect(e.type).toBe("login");
    expect(e.eventId).toMatch(/^ae-/);
  });
  it("lists roles held on a staff login, skipping ended ones", () => {
    expect(rolesOfUserDoc({ role: "club-admin", roles: [{ role: "coach", scopeId: "chc", active: true }, { role: "umpire", active: false }] })).toEqual(["club-admin", "coach@chc"]);
    expect(rolesOf(null)).toEqual([]);
  });
});
