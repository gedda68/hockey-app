import { describe, it, expect } from "vitest";
import type { Db } from "mongodb";
import { afterResultChange, refreshLadders, NO_FINALS_CHECK } from "@/lib/competitions/afterResultChange";
import { getStandingsBundleCached } from "@/lib/competitions/standingsReadCache";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const fakeDb = (fx: Doc[]) => ({ collection: () => ({ find: () => ({ toArray: async () => fx }) }) }) as unknown as Db;
const variant = { publishedOnly: false, requiresResultApproval: false, ladderRules: null, includeRollups: false };
const sc = { seasonCompetitionId: "sc1", resultApprovalRequired: false };
const std = (ids: string[]) => (async () => ids.map((teamId) => ({ teamId }))) as never;

const reg = (id: string, h: string, a: string): Doc => ({ fixtureId: id, matchLevel: "regular", status: "completed", homeTeamId: h, awayTeamId: a, result: { homeScore: 1, awayScore: 0 } });
const finalGame = (home: string, away: string, played: boolean): Doc => ({
  fixtureId: "f1", matchLevel: "finals", status: played ? "completed" : "scheduled", homeTeamId: home, awayTeamId: away,
  result: played ? { homeScore: 2, awayScore: 1 } : null,
  finals: { game: 1, week: 1, name: "Final", home: { kind: "pos", pos: 1 }, away: { kind: "pos", pos: 2 }, grandFinal: true },
});

describe("afterResultChange", () => {
  it("drops the cached ladder so a corrected result shows at once", async () => {
    const fetcher = async () => ({ standings: [] });
    let calls = 0;
    const counted = async () => { calls++; return fetcher(); };
    await getStandingsBundleCached("sc1", variant, counted);
    await getStandingsBundleCached("sc1", variant, counted);
    expect(calls).toBe(1);
    await afterResultChange(fakeDb([]), sc);
    await getStandingsBundleCached("sc1", variant, counted);
    expect(calls).toBe(2);
  });

  it("has nothing to report without finals", async () => {
    expect(await afterResultChange(fakeDb([reg("a", "A", "B")]), sc, { standings: std(["A", "B"]) })).toEqual(NO_FINALS_CHECK);
  });

  it("flags a played final that no longer matches the ladder", async () => {
    const r = await afterResultChange(fakeDb([reg("a", "A", "B"), finalGame("A", "B", true)]), sc, { standings: std(["B", "A"]) });
    expect(r.conflicts).toHaveLength(2);
    expect(r.conflicts[0].message).toMatch(/earlier result may have been corrected/);
  });

  it("counts unplayed finals that now need a different team, and is quiet when all agrees", async () => {
    const fixtures = [reg("a", "A", "B"), finalGame("A", "B", false)];
    expect((await afterResultChange(fakeDb(fixtures), sc, { standings: std(["B", "A"]) })).refills).toBe(2);
    const ok = await afterResultChange(fakeDb(fixtures), sc, { standings: std(["A", "B"]) });
    expect(ok.conflicts).toEqual([]);
    expect(ok.refills).toBe(0);
  });

  it("does not fail the save when the check throws", async () => {
    const boom = (async () => { throw new Error("db down"); }) as never;
    const r = await afterResultChange(fakeDb([reg("a", "A", "B"), finalGame("A", "B", true)]), sc, { standings: boom });
    expect(r).toEqual(NO_FINALS_CHECK);
  });
});

describe("refreshLadders", () => {
  it("ignores blanks and repeats", () => {
    expect(refreshLadders(["x", "x", "", null, undefined, "y"])).toBe(2);
  });
});
