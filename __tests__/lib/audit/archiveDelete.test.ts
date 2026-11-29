import { describe, it, expect, vi, beforeEach } from "vitest";

const store: Record<string, Record<string, unknown>[]> = {};
const audit = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/lib/audit/platformAuditLog", () => ({ logPlatformAudit: (...a: unknown[]) => audit(...a) }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => ({ userId: "u1", email: "a@b.c", role: "club-admin" }) }));

const matches = (d: Record<string, unknown>, f: Record<string, unknown>) => Object.entries(f).every(([k, v]) => d[k] === v);
const coll = (name: string) => ({
  collectionName: name,
  find: (f: Record<string, unknown>) => ({ limit: (n: number) => ({ toArray: async () => (store[name] ?? []).filter((d) => matches(d, f)).slice(0, n) }) }),
  deleteOne: async (f: Record<string, unknown>) => {
    const i = (store[name] ?? []).findIndex((d) => matches(d, f));
    if (i >= 0) store[name].splice(i, 1);
    return { deletedCount: i >= 0 ? 1 : 0 };
  },
  deleteMany: async (f: Record<string, unknown>) => {
    const before = (store[name] ?? []).length;
    store[name] = (store[name] ?? []).filter((d) => !matches(d, f));
    return { deletedCount: before - store[name].length };
  },
  insertMany: async (docs: Record<string, unknown>[]) => { (store[name] ??= []).push(...docs); },
  insertOne: async (doc: Record<string, unknown>) => {
    if ((store[name] ?? []).some((d) => d._id === doc._id)) throw new Error("dup");
    (store[name] ??= []).push(doc);
  },
  findOne: async (f: Record<string, unknown>) => (store[name] ?? []).find((d) => matches(d, f)) ?? null,
  updateOne: async (f: Record<string, unknown>, u: { $set: Record<string, unknown> }) => {
    const d = (store[name] ?? []).find((x) => matches(x, f)); if (d) Object.assign(d, u.$set);
  },
});
vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => ({ collection: (n: string) => coll(n) }) }));

import { archiveDelete, archiveDeleteMany, restoreDeleted, DELETED_COLLECTION } from "@/lib/audit/archiveDelete";

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  audit.mockClear();
  store.clubs = [{ _id: "1", id: "a" }, { _id: "2", id: "b" }];
});

describe("archiveDelete", () => {
  it("copies the document to deleted_records, deletes it and writes an audit entry", async () => {
    const r = await archiveDelete(coll("clubs") as never, { id: "a" }, { reason: "duplicate" });
    expect(r).toMatchObject({ deletedCount: 1, archivedCount: 1 });
    expect(store.clubs).toHaveLength(1);
    const rec = store[DELETED_COLLECTION][0];
    expect(rec).toMatchObject({ collection: "clubs", deletedBy: { userId: "u1" }, reason: "duplicate", restoredAt: null });
    expect((rec.document as { id: string }).id).toBe("a");
    expect(audit).toHaveBeenCalledOnce();
  });
  it("does nothing, and logs nothing, when no document matches", async () => {
    const r = await archiveDelete(coll("clubs") as never, { id: "zzz" });
    expect(r.deletedCount).toBe(0);
    expect(store[DELETED_COLLECTION] ?? []).toHaveLength(0);
    expect(audit).not.toHaveBeenCalled();
  });
  it("archives every document in a deleteMany", async () => {
    store.clubs.push({ _id: "3", id: "c", org: "x" }, { _id: "4", id: "d", org: "x" });
    const r = await archiveDeleteMany(coll("clubs") as never, { org: "x" });
    expect(r).toMatchObject({ deletedCount: 2, archivedCount: 2, truncated: false });
    expect(store[DELETED_COLLECTION]).toHaveLength(2);
  });
});

describe("restoreDeleted", () => {
  it("puts the document back and marks the record restored", async () => {
    await archiveDelete(coll("clubs") as never, { id: "a" });
    const id = String(store[DELETED_COLLECTION][0].deletedId);
    expect(await restoreDeleted(id)).toEqual({ ok: true });
    expect(store.clubs.some((d) => d.id === "a")).toBe(true);
    expect(store[DELETED_COLLECTION][0].restoredAt).toBeTruthy();
    expect(await restoreDeleted(id)).toEqual({ ok: false, error: "Already restored" });
  });
  it("refuses when the id is already taken", async () => {
    await archiveDelete(coll("clubs") as never, { id: "a" });
    store.clubs.push({ _id: "1", id: "new" });
    const r = await restoreDeleted(String(store[DELETED_COLLECTION][0].deletedId));
    expect(r.ok).toBe(false);
  });
});
