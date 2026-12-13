import { describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { findCandidates, mergePair, recentMerges, undoMerge } from "@/lib/members/mergeDuplicates";

type Doc = Record<string, unknown>;
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

/** Small in-memory stand-in for the parts of Db that the merge uses (equality filters only). */
function fakeDb(seed: Record<string, Doc[]>) {
  const data: Record<string, Doc[]> = clone(seed);
  const get = (d: Doc, k: string): unknown => k.split(".").reduce<unknown>((o, seg) => (o as Doc | undefined)?.[seg], d);
  const match = (d: Doc, f: Doc): boolean => Object.entries(f).every(([k, v]) => k === "$or" ? (v as Doc[]).some((x) => match(d, x)) : (v && typeof v === "object" && "$in" in (v as Doc) ? ((v as { $in: unknown[] }).$in).includes(get(d, k)) : get(d, k) === v));
  const col = (name: string) => {
    const rows = () => (data[name] ??= []);
    return {
      find: (f: Doc = {}) => {
        const out = rows().filter((d) => match(d, f)).map(clone);
        const api = { sort: () => api, limit: () => api, toArray: async () => out, [Symbol.asyncIterator]: async function* () { for (const d of out) yield d; } };
        return api;
      },
      findOne: async (f: Doc) => { const d = rows().find((x) => match(x, f)); return d ? clone(d) : null; },
      countDocuments: async (f: Doc) => rows().filter((d) => match(d, f)).length,
      replaceOne: async (f: Doc, doc: Doc) => { const i = rows().findIndex((x) => match(x, f)); if (i >= 0) rows()[i] = clone(doc); },
      insertOne: async (doc: Doc) => { rows().push(clone(doc)); },
      deleteOne: async (f: Doc) => { const i = rows().findIndex((x) => match(x, f)); if (i >= 0) rows().splice(i, 1); },
      updateOne: async (f: Doc, u: { $set: Doc }) => { const d = rows().find((x) => match(x, f)); if (d) Object.assign(d, u.$set); },
    };
  };
  const db = { collection: col, listCollections: () => ({ toArray: async () => Object.keys(data).map((name) => ({ name })) }) } as unknown as Db;
  return { db, data };
}

const person = (memberId: string, club: string, o: Doc = {}): Doc => ({
  _id: `oid-${memberId}`, memberId, clubId: club, roles: [],
  personalInfo: { firstName: "Mitchell", lastName: "Aitchison", dateOfBirth: "2001-05-04" }, ...o,
});
const seed = () => ({
  members: [person("A-1", "c1", { updatedAt: "2026-01-01" }), person("A-2", "c1"), person("OTHER-1", "c9")],
  teamRosters: [{ _id: "r1", memberIds: ["A-2", "Z-9"] }],
  member_audit_log: [{ _id: "h1", memberId: "A-2" }],
});

describe("administrator merge of duplicate members", () => {
  it("moves references onto the kept record, archives the other and leaves history alone", async () => {
    const { db, data } = fakeDb(seed());
    const r = await mergePair(db, { survivorId: "A-1", loserId: "A-2", clubIds: ["c1"], now: new Date("2026-02-01T00:00:00Z") });
    expect(r.ok).toBe(true);
    expect(data.members.map((m) => m.memberId).sort()).toEqual(["A-1", "OTHER-1"]);
    expect(data.teamRosters[0].memberIds).toEqual(["A-1", "Z-9"]);
    expect(data.member_audit_log[0].memberId).toBe("A-2");
    expect(data.members_merged_backup).toHaveLength(1);
    expect(data.member_merge_undo).toHaveLength(1);
    expect(data.member_audit_log.length).toBeGreaterThan(1); // the merge itself is recorded in the history
  });

  it("refuses records outside the association and the same record twice", async () => {
    const { db, data } = fakeDb(seed());
    expect(await mergePair(db, { survivorId: "A-1", loserId: "OTHER-1", clubIds: ["c1"] })).toMatchObject({ ok: false, status: 403 });
    expect(await mergePair(db, { survivorId: "A-1", loserId: "A-1", clubIds: ["c1"] })).toMatchObject({ ok: false, status: 400 });
    expect(data.members).toHaveLength(3);
  });

  it("refuses when both records have their own login", async () => {
    const s = seed();
    (s.members[0] as Doc).auth = { username: "a" };
    (s.members[1] as Doc).auth = { username: "b" };
    const { db, data } = fakeDb(s);
    expect(await mergePair(db, { survivorId: "A-1", loserId: "A-2", clubIds: ["c1"] })).toMatchObject({ ok: false, status: 409 });
    expect(data.members).toHaveLength(3);
  });

  it("keeps the other record's login when the kept record has none", async () => {
    const s = seed();
    (s.members[1] as Doc).auth = { username: "b" };
    const { db, data } = fakeDb(s);
    await mergePair(db, { survivorId: "A-1", loserId: "A-2", clubIds: ["c1"] });
    expect((data.members.find((m) => m.memberId === "A-1")!.auth as Doc).username).toBe("b");
  });

  it("can be undone, putting everything back", async () => {
    const { db, data } = fakeDb(seed());
    const t = new Date("2026-02-01T00:00:00Z");
    const r = await mergePair(db, { survivorId: "A-1", loserId: "A-2", clubIds: ["c1"], now: t });
    if (!r.ok) throw new Error("merge failed");
    expect((await recentMerges(db, ["c1"], t))[0].canUndo).toBe(true);
    expect(await undoMerge(db, { mergeId: r.mergeId, clubIds: ["c1"], now: t })).toEqual({ ok: true });
    expect(data.members.map((m) => m.memberId).sort()).toEqual(["A-1", "A-2", "OTHER-1"]);
    expect(data.teamRosters[0].memberIds).toEqual(["A-2", "Z-9"]);
    expect(data.members_merged_backup).toHaveLength(0);
    expect(await undoMerge(db, { mergeId: r.mergeId, clubIds: ["c1"], now: t })).toMatchObject({ ok: false, status: 409 });
  });

  it("refuses to undo after the window or after the kept record was edited", async () => {
    const a = fakeDb(seed());
    const r1 = await mergePair(a.db, { survivorId: "A-1", loserId: "A-2", clubIds: ["c1"], now: new Date("2026-02-01T00:00:00Z") });
    if (!r1.ok) throw new Error("x");
    expect(await undoMerge(a.db, { mergeId: r1.mergeId, clubIds: ["c1"], now: new Date("2026-04-01T00:00:00Z") })).toMatchObject({ ok: false, status: 410 });

    const b = fakeDb(seed());
    const r2 = await mergePair(b.db, { survivorId: "A-1", loserId: "A-2", clubIds: ["c1"], now: new Date("2026-02-01T00:00:00Z") });
    if (!r2.ok) throw new Error("x");
    b.data.members.find((m) => m.memberId === "A-1")!.updatedAt = "2026-02-05";
    expect(await undoMerge(b.db, { mergeId: r2.mergeId, clubIds: ["c1"], now: new Date("2026-02-06T00:00:00Z") })).toMatchObject({ ok: false, status: 409 });
  });

  it("only lists candidates from the association's own clubs", async () => {
    const s = seed();
    s.members.push(person("B-1", "c9"));
    const { db } = fakeDb(s);
    const c = await findCandidates(db, ["c1"]);
    const ids = c.flatMap((x) => x.members.map((m) => m.memberId)).sort();
    expect(ids).toEqual(["A-1", "A-2"]); // B-1 and OTHER-1 are in another association's club
  });
});
