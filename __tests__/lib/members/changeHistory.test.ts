import { describe, it, expect } from "vitest";
import { summariseChanges, recordMemberChange } from "@/lib/members/changeHistory";

const fakeDb = () => { const rows: Record<string, unknown>[] = []; return { rows, db: { collection: () => ({ insertOne: async (d: Record<string, unknown>) => { rows.push(d); } }) } as never }; };

describe("member change history", () => {
  it("lists the fields that changed with old and new values", () => {
    const c = summariseChanges({ personalInfo: { firstName: "Sam", lastName: "Lee" } }, { personalInfo: { firstName: "Samuel", lastName: "Lee" } });
    expect(c).toEqual([{ field: "personalInfo.firstName", oldValue: "Sam", newValue: "Samuel" }]);
  });
  it("ignores bookkeeping fields", () => {
    expect(summariseChanges({ a: 1, updatedAt: "x", updatedBy: "u" }, { a: 1, updatedAt: "y", updatedBy: "v" })).toEqual([]);
  });
  it("records that sensitive details changed without keeping their values", () => {
    const c = summariseChanges({ medical: { allergies: "nuts" }, emergency: { notes: "call mum" } }, { medical: { allergies: "none" }, emergency: { notes: "x" } });
    expect(c.length).toBe(2);
    for (const x of c) { expect(x.hidden).toBe(true); expect(x.oldValue).toBeNull(); expect(x.newValue).toBeNull(); }
  });
  it("shortens very long values", () => {
    const c = summariseChanges({ bio: "" }, { bio: "x".repeat(500) });
    expect(String(c[0].newValue).length).toBeLessThan(250);
  });
  it("writes who, what and when for an update, and nothing when nothing changed", async () => {
    const { rows, db } = fakeDb();
    expect(await recordMemberChange(db, { memberId: "m1", clubId: "c1", action: "update", before: { a: 1 }, after: { a: 1 }, actor: { userId: "u1" } })).toBe(false);
    expect(await recordMemberChange(db, { memberId: "m1", clubId: "c1", action: "update", before: { a: 1 }, after: { a: 2 }, actor: { userId: "u1", name: "Admin A" } })).toBe(true);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ memberId: "m1", clubId: "c1", action: "update", userId: "u1", userName: "Admin A" });
    expect(rows[0].timestamp).toBeTruthy();
  });
  it("records creation and never throws if the write fails", async () => {
    const { rows, db } = fakeDb();
    await recordMemberChange(db, { memberId: "m2", clubId: "c1", action: "create" });
    expect(rows[0]).toMatchObject({ action: "create", userId: "system" });
    const broken = { collection: () => ({ insertOne: async () => { throw new Error("down"); } }) } as never;
    expect(await recordMemberChange(broken, { memberId: "m3", clubId: "c1", action: "create" })).toBe(false);
  });
});
