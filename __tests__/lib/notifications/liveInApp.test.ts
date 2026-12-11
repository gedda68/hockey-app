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
  const make = (rows: Record<string, unknown>[]) => {
    const seen: { filter: unknown }[] = [];
    let query: Record<string, unknown> = {};
    const db = { collection: (name: string) => name === "members"
      ? { find: (q: Record<string, unknown>) => { query = q; return { limit: () => ({ toArray: async () => rows }) }; } }
      : { bulkWrite: async (ops: { updateOne: { filter: unknown } }[]) => { seen.push(...ops.map((o) => o.updateOne)); return { upsertedCount: ops.length }; } } } as never;
    return { db, seen, query: () => query };
  };

  it("asks for followers of either team who haven't switched it off", async () => {
    const m = make([]);
    await storeLiveInApp(m.db, { homeTeamId: "H", awayTeamId: "A", candidate: c });
    expect(m.query()).toMatchObject({ "fanPreferences.followedTeamIds": { $in: ["H", "A"] }, "fanPreferences.notifyLiveScoresInApp": { $ne: false } });
  });

  it("skips people whose notification preferences are off or have match alerts off", async () => {
    const off = { enabled: true, levels: { global: true, association: true, club: true, personal: true }, categories: { matches: { inApp: false } } };
    const m = make([{ memberId: "a" }, { memberId: "b", notificationPrefs: { enabled: false } }, { memberId: "c", notificationPrefs: off }]);
    expect(await storeLiveInApp(m.db, { homeTeamId: "H", awayTeamId: "A", candidate: c })).toBe(1);
    expect(m.seen).toEqual([{ filter: { memberId: "a", dedupeKey: "live:fx:e1" }, update: expect.anything(), upsert: true }]);
  });

  it("does nothing without any followers", async () => {
    expect(await storeLiveInApp(make([]).db, { homeTeamId: "H", awayTeamId: "A", candidate: c })).toBe(0);
  });
});
