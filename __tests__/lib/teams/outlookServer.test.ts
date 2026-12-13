import { describe, it, expect, vi } from "vitest";
import type { Db } from "mongodb";

const told: { memberId: string; key: string }[] = [];
vi.mock("@/lib/exemptions/notify", () => ({ notifyMember: async (_d: unknown, memberId: string, n: { key: string }) => { told.push({ memberId, key: n.key }); } }));
vi.mock("@/lib/access/guardians", () => ({ isMinor: (dob: string) => dob === "2015-01-01", guardianIdsFor: async () => ["mum"] }));

import { loadOutlook, remindSquad } from "@/lib/teams/outlookServer";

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
    find: (q: Doc = {}) => { const r = (seed[n] ?? []).filter((d) => match(d, q)); const c = { sort: () => c, limit: () => c, toArray: async () => r }; return c; },
  });
  return { collection: col } as unknown as Db;
}
const NOW = new Date("2026-12-14T00:00:00Z");
const roster = (n: number) => Array.from({ length: n }, (_, i) => ({ memberId: `p${i}`, status: "active" }));
const db = () => fake({
  teams: [{ teamId: "t1", clubId: "c1", name: "Div 1", roster: roster(13) }, { teamId: "t9", clubId: "c9", name: "Rivals", roster: [] }],
  league_fixtures: [{ fixtureId: "f1", homeTeamId: "t1", awayTeamId: "t9", scheduledStart: "2026-12-19T06:00:00Z", status: "scheduled", venueName: "Pitch 1" }],
  members: [{ memberId: "p0", personalInfo: { firstName: "Ann", lastName: "A", dateOfBirth: "2015-01-01" } }, { memberId: "p1", personalInfo: { firstName: "Bob", lastName: "B" } }],
  member_availability: [{ memberId: "p1", kind: "unavailable", from: "2026-12-19", to: "2026-12-19", note: "Holiday" }, { memberId: "p2", kind: "unavailable", from: "2026-12-01", to: "2026-12-02" }],
  fixture_lineups: [],
});

describe("team outlook", () => {
  it("counts who is away on match day and warns when the squad is tight", async () => {
    const [m] = await loadOutlook(db(), "c1", { now: NOW });
    expect(m).toMatchObject({ teamName: "Div 1", opponent: "Rivals", home: true, when: "In 5 days" });
    expect(m.away).toEqual([{ memberId: "p1", name: "Bob B", note: "Holiday" }]);
    expect(m.outlook).toMatchObject({ squad: 13, away: 1, available: 12, level: "tight" });
  });
  it("shows nothing for another club or for matches outside the window", async () => {
    expect(await loadOutlook(db(), "c2", { now: NOW })).toEqual([]);
    expect(await loadOutlook(db(), "c1", { now: new Date("2027-02-01T00:00:00Z") })).toEqual([]);
  });
  it("reminds players once each, and a child's guardian too", async () => {
    told.length = 0;
    const r = await remindSquad(db(), "c1", "f1", "t1", "Div 1 v Rivals");
    expect(r).toMatchObject({ ok: true });
    expect(told.map((t) => t.memberId)).toContain("mum");
    expect(told.filter((t) => t.memberId === "p0").length).toBe(1);
    expect((await remindSquad(db(), "c2", "f1", "t1", "x")).ok).toBe(false);
  });
});
