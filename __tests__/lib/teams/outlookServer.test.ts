import { describe, it, expect, vi } from "vitest";
import type { Db } from "mongodb";

const calls: string[] = [];
vi.mock("@/lib/rsvp/process", () => ({
  createRequest: async (_d: unknown, input: { title: string; fixtureId: string }) => { calls.push(`create:${input.title}:${input.fixtureId}`); return { requestId: "R1", invited: 13 }; },
  sendFirstAsk: async () => { calls.push("ask"); return 13; },
  remindNow: async (_d: unknown, id: string) => { calls.push(`remind:${id}`); return 4; },
}));

import { askSquad, loadOutlook } from "@/lib/teams/outlookServer";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
function fake(seed: Record<string, Doc[]>) {
  const match = (d: Doc, q: Doc): boolean => Object.entries(q).every(([k, v]) => {
    if (k === "$or") return (v as Doc[]).some((x) => match(d, x));
    if (v && typeof v === "object" && "$in" in v) return (v.$in as unknown[]).includes(d[k]);
    if (v && typeof v === "object" && "$nin" in v) return !(v.$nin as unknown[]).includes(d[k]);
    if (v && typeof v === "object" && "$ne" in v) return d[k] !== v.$ne;
    if (v && typeof v === "object" && ("$gte" in v || "$lte" in v)) return (!("$gte" in v) || d[k] >= v.$gte) && (!("$lte" in v) || d[k] <= v.$lte);
    return d[k] === v;
  });
  const col = (n: string) => ({
    findOne: async (q: Doc) => (seed[n] ?? []).find((d) => match(d, q)) ?? null,
    find: (q: Doc = {}) => { const r = (seed[n] ?? []).filter((d) => match(d, q)); const c = { sort: () => c, limit: () => c, toArray: async () => r, next: async () => r[0] ?? null }; return c; },
  });
  return { collection: col } as unknown as Db;
}
const NOW = new Date("2026-12-14T00:00:00Z");
const roster = (n: number) => Array.from({ length: n }, (_, i) => ({ memberId: `p${i}`, status: "active", ...(i === 12 ? { roleId: "role-goalkeeper" } : {}) }));
const db = () => fake({
  teams: [{ teamId: "t1", clubId: "c1", name: "Div 1", roster: roster(13) }, { teamId: "t9", clubId: "c9", name: "Rivals", roster: [] }],
  league_fixtures: [{ fixtureId: "f1", homeTeamId: "t1", awayTeamId: "t9", scheduledStart: "2026-12-19T06:00:00Z", status: "scheduled", venueName: "Pitch 1" }],
  members: [{ memberId: "p0", personalInfo: { firstName: "Ann", lastName: "A", dateOfBirth: "2015-01-01" } }, { memberId: "p1", personalInfo: { firstName: "Bob", lastName: "B" } }],
  member_availability: [{ memberId: "p1", kind: "unavailable", from: "2026-12-19", to: "2026-12-19", note: "Holiday" }, { memberId: "p2", kind: "unavailable", from: "2026-12-01", to: "2026-12-02" }],
  fixture_lineups: [],
  rsvp_requests: [], rsvp_invites: [],
});

describe("team outlook", () => {
  it("counts who is away on match day and warns when the squad is tight", async () => {
    const [m] = await loadOutlook(db(), "c1", { now: NOW });
    expect(m).toMatchObject({ teamName: "Div 1", opponent: "Rivals", home: true, when: "In 5 days" });
    expect(m.away).toEqual([{ memberId: "p1", name: "Bob B", note: "Holiday" }]);
    expect(m.outlook).toMatchObject({ squad: 13, away: 1, available: 12, keepers: 1, level: "ok" });
  });
  it("shows nothing for another club or for matches outside the window", async () => {
    expect(await loadOutlook(db(), "c2", { now: NOW })).toEqual([]);
    expect(await loadOutlook(db(), "c1", { now: new Date("2027-02-01T00:00:00Z") })).toEqual([]);
  });
  it("shows who has answered when the squad has been asked, and counts a can't-make-it as away", async () => {
    const seeded = fake({
      teams: [{ teamId: "t1", clubId: "c1", name: "Div 1", roster: roster(14) }], league_fixtures: [{ fixtureId: "f1", homeTeamId: "t1", awayTeamId: "t9", scheduledStart: "2026-12-19T06:00:00Z", status: "scheduled" }], members: [], member_availability: [{ memberId: "p1", kind: "unavailable", from: "2026-12-19", to: "2026-12-19" }], fixture_lineups: [],
      rsvp_requests: [{ requestId: "R1", teamId: "t1", fixtureId: "f1", matchDate: "2026-12-19", createdAt: "x" }],
      rsvp_invites: [{ requestId: "R1", playerId: "p1", response: "in" }, { requestId: "R1", playerId: "p2", response: "out", note: "Work" }, ...["p3", "p4", "p5", "p6", "p7"].map((p) => ({ requestId: "R1", playerId: p, response: "in" })), { requestId: "R1", playerId: "p8", response: "maybe" }],
    });
    const [m] = await loadOutlook(seeded, "c1", { now: NOW });
    expect(m.asked).toBe(true);
    expect(m.away.map((a) => a.memberId)).toEqual(["p1", "p2"]);
    expect(m.outlook.answers).toEqual({ confirmed: 5, maybe: 1, waiting: 6 });
    expect(m.outlook.available).toBe(12);
    expect(m.outlook.text).toMatch(/5 confirmed, 1 maybe, 6 yet to answer/);
  });
  it("sends the can-you-play request once, then only nudges", async () => {
    calls.length = 0;
    const by = { id: "m1", name: "Manager" };
    const first = await askSquad(db(), "c1", "f1", "t1", by, NOW);
    expect(first).toMatchObject({ ok: true, told: 13, reminded: false });
    expect(calls).toEqual(["create:v Rivals:f1", "ask"]);
    expect((await askSquad(db(), "c2", "f1", "t1", by, NOW)).ok).toBe(false);
    expect((await askSquad(db(), "c1", "f1", "t1", by, new Date("2026-12-20T00:00:00Z"))).ok).toBe(false);
  });
});
