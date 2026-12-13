import { describe, expect, it } from "vitest";
import { buildFamilyAccount } from "@/lib/family/account";

const NOW = new Date("2026-06-10T00:00:00Z");
const person = (id: string, first: string, dob: string, extra: Record<string, unknown> = {}) => ({ memberId: id, personalInfo: { firstName: first, lastName: "Jones", dateOfBirth: dob }, membership: { clubId: "c1", status: "active" }, ...extra });
const clubNames = new Map([["c1", "Alpha HC"], ["c2", "Beta HC"]]);
const team = (teamId: string, name: string, clubId: string, ids: string[]) => ({ teamId, name, clubId, roster: ids.map((memberId) => ({ memberId, status: "active" })) });
const base = { me: "parent", clubNames, teams: [], payments: [], fixtures: [], approvals: new Map<string, number>(), pool: [], transfers: [], now: NOW };

describe("family account", () => {
  it("shows me first, then the children oldest first, with ages", () => {
    const v = buildFamilyAccount({ ...base, members: [person("k1", "Kid", "2014-01-01"), person("parent", "Pat", "1980-01-01"), person("k2", "Teen", "2009-01-01")] });
    expect(v.people.map((p) => p.memberId)).toEqual(["parent", "k2", "k1"]);
    expect(v.people[1]).toMatchObject({ age: 17, isMinor: true, mainClub: "Alpha HC" });
    expect(v.people[0].isMinor).toBe(false);
  });
  it("lists teams, the next match and what is owing per person and in total", () => {
    const v = buildFamilyAccount({
      ...base, members: [person("parent", "Pat", "1980-01-01"), person("k1", "Kid", "2014-01-01")],
      teams: [team("t1", "U12 A", "c1", ["k1"]), team("t2", "Opens B", "c2", ["parent"])],
      payments: [{ memberId: "k1", amountCents: 5000, status: "pending" }, { memberId: "k1", amount: 20, status: "failed" }, { memberId: "k1", amountCents: 999, status: "paid" }, { memberId: "parent", amount: 10, status: "pending" }],
      fixtures: [{ homeTeamId: "t1", awayTeamId: "x", scheduledStart: "2026-06-20T01:00:00Z" }, { homeTeamId: "x", awayTeamId: "t1", scheduledStart: "2026-06-14T01:00:00Z" }, { homeTeamId: "t1", awayTeamId: "x", scheduledStart: "2026-06-01T01:00:00Z" }],
    });
    const kid = v.people.find((p) => p.memberId === "k1")!;
    expect(kid.teams).toEqual([{ teamId: "t1", name: "U12 A", clubName: "Alpha HC" }]);
    expect(kid.nextMatch).toEqual({ start: "2026-06-14T01:00:00Z", teamName: "U12 A" });
    expect(kid.owingCents).toBe(7000);
    expect(v.owingCents).toBe(8000);
    expect(v.people.find((p) => p.memberId === "parent")!.nextMatch).toBeNull();
  });
  it("keeps second clubs and loans apart from the main club, and drops last season's", () => {
    const v = buildFamilyAccount({ ...base, members: [person("k1", "Kid", "2012-01-01", { secondaryClubs: [{ clubId: "c2", clubName: "Beta HC", division: "Under 14", seasonYear: "2026" }, { clubId: "c2", clubName: "Old", seasonYear: "2025" }], repLoans: [{ associationName: "Rockhampton", tournamentName: "State U14s", seasonYear: "2026" }] })] });
    expect(v.people[0].mainClub).toBe("Alpha HC");
    expect(v.people[0].alsoPlaysFor).toEqual(["Beta HC (Under 14)", "Rockhampton: State U14s"]);
  });
  it("collects what is waiting for the family to answer", () => {
    const v = buildFamilyAccount({
      ...base, members: [person("k1", "Kid", "2012-01-01")], approvals: new Map([["k1", 2]]),
      pool: [{ memberId: "k1", status: "awaiting_consent", ageGroup: "Under 14", releaseFeeCents: 2500, request: { associationName: "Rockhampton", tournamentName: "State U14s" } }, { memberId: "k1", status: "awaiting_payment", releaseFeeCents: 2500, request: { associationName: "Rockhampton" } }, { memberId: "other", status: "awaiting_consent" }],
      transfers: [{ memberId: "k1", status: "requested", toClubName: "Beta HC" }, { memberId: "k1", kind: "second_club", status: "awaiting_payment", releaseFeeCents: 1000, toClubName: "Beta HC" }, { memberId: "k1", status: "completed", toClubName: "Gamma" }],
    });
    const kinds = v.people[0].waiting.map((w) => w.kind).sort();
    expect(kinds).toEqual(["approval", "fee", "fee", "pool", "transfer"]);
    expect(v.waitingCount).toBe(5);
    expect(v.people[0].waiting.find((w) => w.kind === "pool")!.text).toContain("$25.00");
  });
});
