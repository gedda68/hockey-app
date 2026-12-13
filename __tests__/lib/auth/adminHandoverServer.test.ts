import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Db } from "mongodb";

const sent: { to: string; subject: string }[] = [];
const told: { memberId: string; title: string }[] = [];
vi.mock("@/lib/email/client", () => ({ sendEmail: async (m: { to: string; subject: string }) => { sent.push(m); } }));
vi.mock("@/lib/exemptions/notify", () => ({ notifyMember: async (_d: unknown, memberId: string, n: { title: string }) => { told.push({ memberId, title: n.title }); } }));
vi.mock("@/lib/auth/authEvents", () => ({ logAuthEvent: async () => undefined }));
vi.mock("@/lib/auth/accountGate", () => ({ forgetAccountState: () => undefined }));

import { startHandover, respondToHandover, tickChecklist, remindOverdueHandovers, HANDOVERS, type Actor } from "@/lib/auth/adminHandoverServer";
import { canManageAccount, type OrgTree } from "@/lib/auth/accountRules";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
function fake(seed: Record<string, Doc[]>) {
  const data = seed;
  const match = (d: Doc, q: Doc): boolean => Object.entries(q).every(([k, v]) => {
    if (k === "$or") return (v as Doc[]).some((x) => match(d, x));
    if (v && typeof v === "object" && "$exists" in v) return (d[k] !== undefined) === v.$exists;
    return d[k] === v;
  });
  const col = (n: string) => {
    const rows = (data[n] ??= []);
    return {
      findOne: async (q: Doc) => rows.find((d) => match(d, q)) ?? null,
      find: (q: Doc = {}) => { const r = rows.filter((d) => match(d, q)); const c = { sort: () => c, limit: () => c, toArray: async () => r }; return c; },
      insertOne: async (d: Doc) => { rows.push({ ...d }); },
      updateOne: async (q: Doc, u: Doc) => {
        const d = rows.find((x) => match(x, q)); if (!d) return { modifiedCount: 0, matchedCount: 0 };
        Object.assign(d, u.$set ?? {});
        for (const [k, v] of Object.entries(u.$push ?? {})) (d[k] ??= []).push(v);
        for (const [k, v] of Object.entries(u.$inc ?? {})) d[k] = (d[k] ?? 0) + (v as number);
        for (const k of Object.keys(u.$unset ?? {})) delete d[k];
        return { modifiedCount: 1, matchedCount: 1 };
      },
    };
  };
  return { collection: col, data } as unknown as Db & { data: Record<string, Doc[]> };
}

const tree: OrgTree = { associationParent: { state: null, city: "state" }, clubAssociation: {} };
const actorOf = (userId: string, role: string, associationId: string | null): Actor => ({ userId, role, associationId, clubId: null, kind: "user", id: userId, name: userId });
const user = (userId: string, role: string, extra: Doc = {}): Doc => ({ userId, role, status: "active", associationId: "city", clubId: null, firstName: userId, lastName: "X", email: `${userId}@x.org`, memberId: `m-${userId}`, roles: [{ role, scopeType: "association", scopeId: "city", active: true }], ...extra });
let db: ReturnType<typeof fake>;
beforeEach(() => {
  sent.length = 0; told.length = 0;
  db = fake({ associations: [{ associationId: "city", name: "City Hockey" }], users: [user("ann", "association-admin"), user("bob", "assoc-committee"), user("cat", "assoc-committee", { email: "" })] });
});

describe("handover workflow", () => {
  it("asks first, switches only on acceptance, and never leaves the association without an admin", async () => {
    const r = await startHandover(db, tree, actorOf("ann", "association-admin", "city"), { orgKind: "association", orgId: "city", toUserId: "bob" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const users = db.data.users;
    expect(users.find((u) => u.userId === "ann")!.role).toBe("association-admin");
    expect(users.find((u) => u.userId === "bob")!.role).toBe("assoc-committee");
    expect(sent.map((s) => s.to)).toEqual(["bob@x.org"]);
    expect(told[0].memberId).toBe("m-bob");

    const done = await respondToHandover(db, actorOf("bob", "assoc-committee", "city"), r.handover.handoverId, "accept");
    expect(done.ok).toBe(true);
    expect(users.find((u) => u.userId === "bob")!.role).toBe("association-admin");
    expect(users.find((u) => u.userId === "ann")!.role).toBe("assoc-committee");
    expect(users.find((u) => u.userId === "ann")!.sessionVersion).toBe(1);
    expect(db.data[HANDOVERS][0].checklistDue).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("a decline leaves everything as it was", async () => {
    const r = await startHandover(db, tree, actorOf("ann", "association-admin", "city"), { orgKind: "association", orgId: "city", toUserId: "bob" });
    if (!r.ok) throw new Error("start");
    await respondToHandover(db, actorOf("bob", "assoc-committee", "city"), r.handover.handoverId, "decline");
    expect(db.data.users.find((u) => u.userId === "ann")!.role).toBe("association-admin");
    expect(db.data.users.find((u) => u.userId === "bob")!.role).toBe("assoc-committee");
  });

  it("blocks the wrong people and the wrong successors", async () => {
    expect((await startHandover(db, tree, actorOf("bob", "assoc-committee", "city"), { orgKind: "association", orgId: "city", toUserId: "bob", fromUserId: "ann" })).ok).toBe(false);
    const noEmail = await startHandover(db, tree, actorOf("ann", "association-admin", "city"), { orgKind: "association", orgId: "city", toUserId: "cat" });
    expect(!noEmail.ok && noEmail.error).toMatch(/email/);
    const r = await startHandover(db, tree, actorOf("ann", "association-admin", "city"), { orgKind: "association", orgId: "city", toUserId: "bob" });
    expect(r.ok).toBe(true);
    expect((await startHandover(db, tree, actorOf("ann", "association-admin", "city"), { orgKind: "association", orgId: "city", toUserId: "bob" })).ok).toBe(false); // one at a time
    if (!r.ok) return;
    expect((await respondToHandover(db, actorOf("ann", "association-admin", "city"), r.handover.handoverId, "accept")).ok).toBe(false);
  });

  it("lets the association above force it, with a reason, and tells the outgoing admin", async () => {
    const parent = actorOf("pat", "association-admin", "state");
    expect((await startHandover(db, tree, parent, { orgKind: "association", orgId: "city", toUserId: "bob", fromUserId: "ann" })).ok).toBe(false);
    const r = await startHandover(db, tree, parent, { orgKind: "association", orgId: "city", toUserId: "bob", fromUserId: "ann", reason: "Ann has left and cannot be reached" });
    expect(r.ok && r.handover.forced).toBe(true);
    expect(sent.map((s) => s.to).sort()).toEqual(["ann@x.org", "bob@x.org"]);
  });

  it("ticks the checklist, only for the two people, and reminds when overdue", async () => {
    const r = await startHandover(db, tree, actorOf("ann", "association-admin", "city"), { orgKind: "association", orgId: "city", toUserId: "bob" });
    if (!r.ok) throw new Error("start");
    const id = r.handover.handoverId;
    expect((await tickChecklist(db, actorOf("ann", "association-admin", "city"), id, "bank", true)).ok).toBe(false); // not accepted yet
    await respondToHandover(db, actorOf("bob", "assoc-committee", "city"), id, "accept");
    expect((await tickChecklist(db, actorOf("zed", "coach", "city"), id, "bank", true)).ok).toBe(false);
    const t = await tickChecklist(db, actorOf("ann", "assoc-committee", "city"), id, "bank", true);
    expect(t.ok && t.handover.checklist.find((c) => c.key === "bank")!.done).toBe(true);
    told.length = 0;
    const later = new Date(Date.now() + 20 * 86_400_000);
    expect(await remindOverdueHandovers(db, later, true)).toEqual({ overdue: 1, reminded: 0 });
    expect(await remindOverdueHandovers(db, later)).toEqual({ overdue: 1, reminded: 1 });
    expect(told).toHaveLength(2);
    expect((await remindOverdueHandovers(db, later)).overdue).toBe(0); // not again within a week
  });
});

describe("last administrator protection", () => {
  const t = (action: "disable" | "delete" | "restrict" | "update") => canManageAccount(tree, { role: "super-admin", userId: "s", kind: "user" }, { role: "association-admin", userId: "ann", associationId: "city", kind: "user" }, { action, lastOrgAdmin: true });
  it("stops disabling, removing or restricting the only administrator, even for a super admin", () => {
    for (const a of ["disable", "delete", "restrict"] as const) expect(t(a)).toMatchObject({ ok: false, reason: expect.stringMatching(/Hand over/) });
    expect(t("update").ok).toBe(true);
  });
});
