import { describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";
import { dryRunDb } from "@/lib/bulk-import/dryRun";

function fakeDb(existing: boolean) {
  const calls: string[] = [];
  const coll = {
    findOne: vi.fn(async () => (existing ? { _id: 1 } : null)),
    countDocuments: vi.fn(async () => (existing ? 1 : 0)),
    insertOne: vi.fn(async () => { calls.push("insertOne"); }),
    updateOne: vi.fn(async () => { calls.push("updateOne"); }),
  };
  return { db: { collection: () => coll } as unknown as Db, coll, calls };
}

describe("import preview database", () => {
  it("passes reads through and saves nothing", async () => {
    const { db, coll, calls } = fakeDb(true);
    const d = dryRunDb(db);
    expect(await d.collection("x").findOne({ a: 1 })).toEqual({ _id: 1 });
    const ins = await d.collection("x").insertOne({ a: 1 });
    expect(ins.acknowledged).toBe(true);
    await d.collection("x").updateOne({ a: 1 }, { $set: { b: 2 } });
    expect(calls).toEqual([]);
    expect(coll.insertOne).not.toHaveBeenCalled();
    expect(coll.updateOne).not.toHaveBeenCalled();
  });
  it("says whether an update would match, by asking", async () => {
    const hit = await dryRunDb(fakeDb(true).db).collection("x").updateOne({ a: 1 }, {});
    expect(hit.matchedCount).toBe(1);
    const miss = await dryRunDb(fakeDb(false).db).collection("x").updateOne({ a: 1 }, {});
    expect(miss.matchedCount).toBe(0);
    const up = await dryRunDb(fakeDb(false).db).collection("x").updateOne({ a: 1 }, {}, { upsert: true });
    expect(up.upsertedCount).toBe(1);
  });
});
