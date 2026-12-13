import { describe, it, expect } from "vitest";
import { cleanSiteStats } from "@/lib/analytics/cleanSiteStats";

function fakeDb() {
  const stats = [
    { kind: "player", ref: "ADU1" }, { kind: "player", ref: "ADU1" }, { kind: "player", ref: "KID1" }, { kind: "player", ref: "UNK1" },
  ];
  const members = [
    { memberId: "ADU1", personalInfo: { dateOfBirth: "1990-01-01" } },
    { memberId: "KID1", personalInfo: { dateOfBirth: "2015-01-01" } },
    { memberId: "UNK1", personalInfo: {} },
  ];
  const deletes: unknown[] = [];
  const db = { collection: (n: string) => n === "members"
    ? { find: () => ({ toArray: async () => members }) }
    : { find: () => ({ toArray: async () => stats }), deleteMany: async (q: unknown) => { deletes.push(q); return { deletedCount: 2 }; } } };
  return { db: db as never, deletes };
}

describe("site statistics name clean-up", () => {
  it("counts but changes nothing on a dry run", async () => {
    const { db, deletes } = fakeDb();
    expect(await cleanSiteStats(db, false)).toEqual({ playerRows: 4, toRemove: 2, removed: 0 });
    expect(deletes).toEqual([]);
  });
  it("removes only rows naming people who must not be named", async () => {
    const { db, deletes } = fakeDb();
    const r = await cleanSiteStats(db, true);
    expect(r.removed).toBe(2);
    expect(deletes).toEqual([{ kind: "player", ref: { $in: ["KID1", "UNK1"] } }]);
  });
});
