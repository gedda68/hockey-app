import { describe, expect, it } from "vitest";
import { clubFixtureRows, clubLadderRows } from "@/lib/clubFixtures";
import { buildMenuForUser } from "@/lib/admin/buildMenu";
import { evaluateAdminRouteAccess } from "@/lib/auth/adminRouteAccess";

const names = new Map([["t1", "U12"], ["t2", "Brothers"], ["t3", "U14"]]);
const base = { fixtureId: "f1", homeTeamId: "t1", awayTeamId: "t2", scheduledStart: "2026-12-12T01:00:00.000Z", venueName: "Oval", round: 4 };

describe("clubFixtureRows", () => {
  it("gives an upcoming match from the club team's side, with no score", () => {
    const [r] = clubFixtureRows(base, new Set(["t1"]), names);
    expect(r).toMatchObject({ team: "U12", opponent: "Brothers", home: true, score: null, outcome: null, round: 4 });
  });
  it("shows our score first and the outcome, home or away", () => {
    const done = { ...base, status: "completed", result: { homeScore: 1, awayScore: 3 } };
    expect(clubFixtureRows(done, new Set(["t1"]), names)[0]).toMatchObject({ score: { us: 1, them: 3 }, outcome: "Lost" });
    expect(clubFixtureRows(done, new Set(["t2"]), names)[0]).toMatchObject({ team: "Brothers", home: false, score: { us: 3, them: 1 }, outcome: "Won" });
    expect(clubFixtureRows({ ...base, resultStatus: "approved", result: { homeScore: 2, awayScore: 2 } }, new Set(["t1"]), names)[0].outcome).toBe("Drawn");
  });
  it("ignores a score that is not approved or completed, other clubs' matches and matches with no start", () => {
    expect(clubFixtureRows({ ...base, result: { homeScore: 2, awayScore: 0 } }, new Set(["t1"]), names)[0].score).toBeNull();
    expect(clubFixtureRows(base, new Set(["t3"]), names)).toEqual([]);
    expect(clubFixtureRows({ ...base, scheduledStart: null }, new Set(["t1"]), names)).toEqual([]);
  });
  it("gives two rows when a club plays itself", () => {
    expect(clubFixtureRows(base, new Set(["t1", "t2"]), names)).toHaveLength(2);
  });
});

describe("club fixtures page access", () => {
  const user = (role: string) => ({ role, clubId: "x", scopedRoles: [{ role, scopeType: "club", scopeId: "x" }] }) as never;
  it("is in the menu for club staff only", () => {
    for (const r of ["club-admin", "coach", "manager", "team-selector"]) expect(buildMenuForUser(user(r)).some((i) => i.href === "/admin/club-fixtures"), r).toBe(true);
    for (const r of ["umpire", "parent", "member"]) expect(buildMenuForUser(user(r)).some((i) => i.href === "/admin/club-fixtures"), r).toBe(false);
    expect(evaluateAdminRouteAccess("/admin/club-fixtures", user("umpire"))).not.toBe("allow");
    expect(evaluateAdminRouteAccess("/admin/club-fixtures", user("coach"))).toBe("allow");
  });
});

describe("clubLadderRows", () => {
  const row = (pos: number, teamId: string, pts: number) => ({ pos, teamId, teamName: teamId === "t1" ? "U12" : null, p: 5, w: 3, d: 1, l: 1, gd: 4, pts });
  it("ranks the ladder and marks the club's own teams", () => {
    const out = clubLadderRows([row(2, "t1", 10), row(1, "t9", 13)], new Set(["t1"]));
    expect(out.map((r) => r.team)).toEqual(["t9", "U12"]);
    expect(out.map((r) => r.mine)).toEqual([false, true]);
  });
});
