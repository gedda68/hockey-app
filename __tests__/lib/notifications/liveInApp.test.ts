import { describe, it, expect } from "vitest";
import { liveCandidate, storeLiveInApp, LIVE_IN_APP_TTL_MS } from "@/lib/notifications/liveInApp";

const NOW = Date.parse("2026-12-12T01:00:00.000Z");
const c = liveCandidate({ key: "fx:e1", title: "GOAL! Home", message: "Home 1–0 Away", link: "/x", nowMs: NOW });

describe("liveCandidate", () => {
  it("is a short-lived match alert, unique per goal", () => {
    expect(c).toMatchObject({ dedupeKey: "live:fx:e1", category: "matches", level: "personal", type: "live-score" });
    expect(Date.parse(c.expiresAt) - NOW).toBe(LIVE_IN_APP_TTL_MS);
  });
});

describe("storeLiveInApp", () => {
  type Rows = { follows?: Record<string, unknown>[]; legacy?: Record<string, unknown>[]; people?: Record<string, unknown>[] };
  const make = (rows: Rows) => {
    const written: { filter: unknown; doc: Record<string, unknown> }[] = [];
    const queries: Record<string, unknown>[] = [];
    const find = (list: Record<string, unknown>[]) => ({ limit: () => ({ toArray: async () => list }) });
    const db = {
      collection: (name: string) => name === "member_follows"
        ? { find: (q: Record<string, unknown>) => { queries.push(q); return find(rows.follows ?? []); } }
        : name === "members"
          ? { find: (q: Record<string, unknown>) => { queries.push(q); const inIds = (q.memberId as { $in?: string[] } | undefined)?.$in; return find("fanPreferences.followedTeamIds" in q ? rows.legacy ?? [] : (rows.people ?? []).filter((p) => !inIds || inIds.includes(String(p.memberId)))); } }
          : { bulkWrite: async (ops: { updateOne: { filter: unknown; update: { $setOnInsert: Record<string, unknown> } } }[]) => { written.push(...ops.map((o) => ({ filter: o.updateOne.filter, doc: o.updateOne.update.$setOnInsert }))); return { upsertedCount: ops.length }; } },
    } as never;
    return { db, written, queries };
  };
  const run = (m: ReturnType<typeof make>, what: "goal" | "fulltime" = "goal", refs = ["match:fx", "team:H", "club:C1"]) => storeLiveInApp(m.db, { refs, what, candidate: c });

  it("looks for follows of any of the match's refs", async () => {
    const m = make({});
    await run(m);
    expect(m.queries[0]).toEqual({ $or: [{ kind: "match", targetId: "fx" }, { kind: "team", targetId: "H" }, { kind: "club", targetId: "C1" }] });
  });

  it("goal alerts go to followers with goals on; results-only followers wait for full time", async () => {
    const rows = { follows: [{ memberId: "a", goals: true, results: true }, { memberId: "b", goals: false, results: true }], people: [{ memberId: "a" }, { memberId: "b" }] };
    const goal = make(rows);
    expect(await run(goal, "goal")).toBe(1);
    expect(goal.written.map((w) => (w.filter as { memberId: string }).memberId)).toEqual(["a"]);
    const ft = make(rows);
    expect(await run(ft, "fulltime")).toBe(2);
  });

  it("includes the older followed-teams list once, and stores the refs for badges", async () => {
    const m = make({ follows: [{ memberId: "a", goals: true, results: true }], legacy: [{ memberId: "a" }, { memberId: "z" }], people: [{ memberId: "a" }, { memberId: "z" }] });
    await run(m);
    expect(m.written).toHaveLength(2);
    expect(m.written[0].doc.refs).toEqual(["match:fx", "team:H", "club:C1"]);
    expect(m.written[0].doc).toMatchObject({ source: "live", category: "matches", readAt: null });
  });

  it("skips people whose notification preferences are off or have match alerts off", async () => {
    const off = { enabled: true, levels: { global: true, association: true, club: true, personal: true }, categories: { matches: { inApp: false } } };
    const m = make({ follows: ["a", "b", "c"].map((memberId) => ({ memberId, goals: true, results: true })), people: [{ memberId: "a" }, { memberId: "b", notificationPrefs: { enabled: false } }, { memberId: "c", notificationPrefs: off }] });
    expect(await run(m)).toBe(1);
  });

  it("does nothing without refs or followers", async () => {
    expect(await run(make({}), "goal", [])).toBe(0);
    expect(await run(make({}))).toBe(0);
  });
});
