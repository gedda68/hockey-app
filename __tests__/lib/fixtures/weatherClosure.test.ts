import { beforeEach, describe, expect, it, vi } from "vitest";

const told: { memberId: string; title: string; message: string; key: string }[] = [];
vi.mock("@/lib/exemptions/notify", () => ({ notifyMember: vi.fn(async (_db: unknown, memberId: string, n: { title: string; message: string; key: string }) => { told.push({ memberId, ...n }); }) }));

import { disruptionRecipients, notifyAfterPatch } from "@/lib/fixtures/disruptionNotify";
import { closeDay } from "@/lib/fixtures/weatherClosure";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
function fakeDb(data: Record<string, Doc[]>) {
  const get = (d: Doc, k: string): any => k.split(".").reduce((o: any, p) => (Array.isArray(o) ? o.map((x) => x?.[p]) : o?.[p]), d); // eslint-disable-line @typescript-eslint/no-explicit-any
  const match = (d: Doc, q: Doc): boolean => Object.entries(q).every(([k, v]) => {
    if (k === "$or") return (v as Doc[]).some((x) => match(d, x));
    const val = get(d, k);
    if (v && typeof v === "object" && !Array.isArray(v)) {
      if ("$in" in v) return Array.isArray(val) ? val.some((x) => (v.$in as unknown[]).includes(x)) : (v.$in as unknown[]).includes(val);
      if ("$gte" in v || "$lte" in v) return (!("$gte" in v) || String(val) >= String(v.$gte)) && (!("$lte" in v) || String(val) <= String(v.$lte));
      if ("$exists" in v) return (val !== undefined) === v.$exists;
    }
    return val === v;
  });
  const col = (name: string) => ({
    find: (q: Doc) => { const rows = () => (data[name] ?? []).filter((d) => match(d, q)); const c = { limit: () => c, toArray: async () => rows() }; return c; },
    updateOne: async (q: Doc, u: Doc) => { const d = (data[name] ?? []).find((x) => match(x, q)); if (!d) return { modifiedCount: 0 }; Object.assign(d, u.$set ?? {}); for (const k of Object.keys(u.$unset ?? {})) delete d[k]; for (const [k, v] of Object.entries(u.$push ?? {})) (d[k] ??= []).push(v); return { modifiedCount: 1 }; },
  });
  return { collection: col } as never;
}
const dob = (yearsAgo: number) => `${new Date().getFullYear() - yearsAgo}-01-01`;
const base = (): Record<string, Doc[]> => ({
  teams: [
    { teamId: "t1", name: "Alpha A", roster: [{ memberId: "p1", status: "active" }, { memberId: "kid", status: "active" }, { memberId: "gone", status: "removed" }], leadership: { captain: "p1", viceCaptains: ["vc"] } },
    { teamId: "t2", name: "Beta A", roster: [{ memberId: "p2", status: "active" }] },
  ],
  members: [
    { memberId: "p1", personalInfo: { firstName: "Pat", dateOfBirth: dob(30) } },
    { memberId: "kid", personalInfo: { firstName: "Sam", dateOfBirth: dob(12), relatedMembers: [{ memberId: "mum", relationshipType: "Mother" }] } },
    { memberId: "p2", personalInfo: { firstName: "Quinn", dateOfBirth: dob(25) } },
    { memberId: "fan", fanPreferences: { followedTeamIds: ["t2"] } },
    { memberId: "ump", personalInfo: {} },
  ],
  association_official_register: [{ memberId: "ump", umpireNumber: "U9" }],
  league_fixtures: [
    { fixtureId: "f1", owningAssociationId: "a1", seasonCompetitionId: "sc1", homeTeamId: "t1", awayTeamId: "t2", scheduledStart: "2026-06-20T00:00:00Z", venueName: "Hockey World", status: "scheduled", round: 3, umpires: [{ umpireId: "U9", umpireType: "field" }, { umpireId: "x", allocationStatus: "declined" }] },
    { fixtureId: "f2", owningAssociationId: "a1", seasonCompetitionId: "sc1", homeTeamId: "t1", awayTeamId: "t2", scheduledStart: "2026-06-20T02:00:00Z", venueName: "Other Ground", status: "scheduled" },
    { fixtureId: "f3", owningAssociationId: "a2", seasonCompetitionId: "sc9", homeTeamId: "t1", awayTeamId: "t2", scheduledStart: "2026-06-20T01:00:00Z", venueName: "Hockey World", status: "scheduled" },
  ],
  season_competitions: [{ seasonCompetitionId: "sc1", displayName: "Premier League" }],
});
const input = { associationId: "a1", day: "2026-06-20", by: "u1", byName: "Reg" } as const;

beforeEach(() => { told.length = 0; });

describe("who is told", () => {
  it("players on both teams, a minor's guardian, appointed officials and followers, each once", async () => {
    const r = await disruptionRecipients(fakeDb(base()), { homeTeamId: "t1", awayTeamId: "t2", umpires: base().league_fixtures[0].umpires });
    const by = (a: string) => r.filter((x) => x.audience === a).map((x) => x.memberId).sort();
    expect(by("player")).toEqual(["kid", "p1", "p2", "vc"].sort());
    expect(by("guardian")).toEqual(["mum"]);
    expect(r.find((x) => x.memberId === "mum")?.child).toBe("Sam");
    expect(by("official")).toEqual(["ump"]);
    expect(by("follower")).toEqual(["fan"]);
    expect(new Set(r.map((x) => x.memberId)).size).toBe(r.length);
  });
  it("can leave followers out, and leaves out players who were removed from the team", async () => {
    const r = await disruptionRecipients(fakeDb(base()), { homeTeamId: "t1", awayTeamId: "t2" }, { skipFollowers: true });
    expect(r.map((x) => x.memberId)).not.toContain("fan");
    expect(r.map((x) => x.memberId)).not.toContain("gone");
  });
});

describe("a weather closure", () => {
  it("previewing changes nothing and tells nobody", async () => {
    const data = base();
    const r = await closeDay(fakeDb(data), { ...input, action: "postponed", reason: "lightning" }, { dryRun: true });
    expect(r.matches.map((m) => m.fixtureId)).toEqual(["f1", "f2"]);
    expect(r.matches[0]).toMatchObject({ homeName: "Alpha A", awayName: "Beta A", competition: "Premier League" });
    expect(data.league_fixtures.every((f) => f.status === "scheduled")).toBe(true);
    expect(told).toHaveLength(0);
  });
  it("postpones only the chosen ground of this association, records why, and tells everyone with the reason", async () => {
    const data = base();
    const r = await closeDay(fakeDb(data), { ...input, venueName: "Hockey World", action: "postponed", reason: "lightning", note: "Check the club page at 7am." }, { dryRun: false });
    expect(r.changed).toBe(1);
    expect(data.league_fixtures.map((f) => f.status)).toEqual(["postponed", "scheduled", "scheduled"]);
    expect(data.league_fixtures[0]).toMatchObject({ disruptionReason: "lightning", disruptionNote: "Check the club page at 7am." });
    expect(data.league_fixtures[0].disruptionLog[0]).toMatchObject({ from: "scheduled", to: "postponed", by: "u1" });
    expect(r.told).toBe(7);
    const player = told.find((t) => t.memberId === "p1")!;
    expect(player.title).toBe("Match postponed");
    expect(player.message).toContain("lightning");
    expect(told.find((t) => t.memberId === "mum")!.message).toContain("Sam's match");
    expect(told.find((t) => t.memberId === "ump")!.message).toMatch(/appointed to/);
    expect(told.find((t) => t.memberId === "fan")!.message).toMatch(/follow/);
  });
  it("running it twice doesn't postpone or tell anyone again", async () => {
    const data = base();
    const db = fakeDb(data);
    await closeDay(db, { ...input, action: "postponed", reason: "weather" }, { dryRun: false });
    told.length = 0;
    const again = await closeDay(db, { ...input, action: "postponed", reason: "weather" }, { dryRun: false });
    expect(again.changed).toBe(0);
    expect(told).toHaveLength(0);
  });
  it("puts postponed matches back on and says so", async () => {
    const data = base();
    const db = fakeDb(data);
    await closeDay(db, { ...input, action: "postponed", reason: "weather" }, { dryRun: false });
    told.length = 0;
    const r = await closeDay(db, { ...input, action: "reinstate" }, { dryRun: false });
    expect(r.changed).toBe(2);
    expect(data.league_fixtures[0].status).toBe("scheduled");
    expect(data.league_fixtures[0].disruptionReason).toBeUndefined();
    expect(told.find((t) => t.memberId === "p1")!.title).toBe("Match back on");
  });
});

describe("after staff change a match", () => {
  const before = { fixtureId: "f1", status: "scheduled", scheduledStart: "2026-06-20T00:00:00Z", venueName: "A", published: true, homeTeamId: "t1", awayTeamId: "t2" };
  it("announces a cancellation, with followers skipped when the old email path already covers them", async () => {
    const r = await notifyAfterPatch(fakeDb(base()), before, { ...before, status: "cancelled" }, { reason: "heat", skipFollowers: true });
    expect(r.kind).toBe("cancelled");
    expect(told.map((t) => t.memberId)).not.toContain("fan");
    expect(told[0].message).toContain("heat");
  });
  it("announces a new time only for published matches", async () => {
    expect((await notifyAfterPatch(fakeDb(base()), before, { ...before, scheduledStart: "2026-06-21T00:00:00Z" }, {})).told).toBeGreaterThan(0);
    told.length = 0;
    expect((await notifyAfterPatch(fakeDb(base()), { ...before, published: false }, { ...before, published: false, scheduledStart: "2026-06-21T00:00:00Z" }, {})).told).toBe(0);
  });
  it("says nothing when nothing relevant changed", async () => {
    expect(await notifyAfterPatch(fakeDb(base()), before, { ...before, published: false }, {})).toEqual({ kind: null, told: 0 });
  });
});
