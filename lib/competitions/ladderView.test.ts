import { describe, it, expect } from "vitest";
import { buildSeasonLadderView, formAndNext, seasonLadderMeta, shootoutCounts } from "./ladderView";

const fx = (id: string, h: string, a: string, hs: number, as: number, date: string, extra: Record<string, unknown> = {}) => ({ fixtureId: id, homeTeamId: h, awayTeamId: a, status: "completed", resultStatus: "approved", scheduledStart: `${date}T09:00:00Z`, result: { resultType: "normal", homeScore: hs, awayScore: as, ...extra } });
const teams = [{ teamId: "a", club: "Alpha", pos: 1, p: 2, w: 2, d: 0, l: 0, goalsFor: 3, goalsAgainst: 1, gd: 2, pts: 6 }, { teamId: "b", club: "Bravo", pos: 2, p: 2, w: 0, d: 0, l: 2, goalsFor: 1, goalsAgainst: 3, gd: -2, pts: 0 }];

describe("season ladder view", () => {
  const fixtures = [fx("1", "a", "b", 2, 0, "2026-09-05"), fx("2", "b", "a", 1, 1, "2026-09-12", { shootoutHomeScore: 2, shootoutAwayScore: 3 }), fx("3", "a", "b", 1, 0, "2026-09-12", { x: 1 }), { ...fx("f", "a", "b", 1, 0, "2026-10-01"), matchLevel: "finals" }];
  it("counts shootout wins and losses only when shootouts are on", () => {
    expect(shootoutCounts(fixtures, true, false).size).toBe(0);
    expect(shootoutCounts(fixtures, true, true).get("a")).toEqual({ sw: 1, sl: 0 });
    expect(shootoutCounts(fixtures, true, true).get("b")).toEqual({ sw: 0, sl: 1 });
  });
  it("reports games, match days and the latest date, ignoring finals", () => {
    expect(seasonLadderMeta(fixtures, true)).toEqual({ gamesPlayed: 3, day: 2, asOf: "2026-09-12" });
  });
  it("splits shootout results out of wins and losses", () => {
    const v = buildSeasonLadderView({ teams: [{ ...teams[0], w: 2, d: 0 }, { ...teams[1], l: 2 }], fixtures, sc: { resultApprovalRequired: true, ladderRules: { shootouts: true, pointsWin: 4, pointsShootoutWin: 2, pointsShootoutLoss: 1 } }, title: "T", label: "L" });
    expect(v.shootouts).toBe(true);
    expect(v.ladders[0].rows.map((r) => [r.w, r.sw, r.sl, r.l])).toEqual([[1, 1, 0, 0], [0, 0, 1, 1]]);
    expect(v.points.pointsWin).toBe(4);
  });
  it("shows plain draws when shootouts are off, with the standard points", () => {
    const v = buildSeasonLadderView({ teams, fixtures, sc: { resultApprovalRequired: true }, title: "T", label: "L" });
    expect(v.shootouts).toBe(false);
    expect(v.ladders[0].rows.every((r) => r.sw === 0 && r.sl === 0)).toBe(true);
    expect(v.points.pointsWin).toBe(3);
    expect(v.knockoutTieBreak).toContain("organisers");
  });
});

describe("form and next", () => {
  const t = [{ teamId: "a", club: "A", icon: "/a.png", pts: 0 }, { teamId: "b", club: "B", icon: "/b.png", pts: 0 }, { teamId: "c", club: "C", pts: 0 }];
  const g = (id: string, h: string, a: string, hs: number | null, as: number | null, start: string, round: number, extra: object = {}) => ({ fixtureId: id, homeTeamId: h, awayTeamId: a, scheduledStart: start, round, status: hs == null ? "scheduled" : "completed", ...(hs == null ? {} : { result: { resultType: "normal", homeScore: hs, awayScore: as } }), ...extra });
  it("shows the last five results oldest first and the next game's opponent", () => {
    const fx = [g("1", "a", "b", 2, 0, "2027-03-01T00:00:00Z", 1), g("2", "c", "a", 1, 1, "2027-03-08T00:00:00Z", 2), g("3", "a", "c", 0, 3, "2027-03-15T00:00:00Z", 3), g("4", "b", "a", null, null, "2999-01-01T00:00:00Z", 4), g("5", "a", "b", 9, 0, "2027-03-20T00:00:00Z", 5, { matchLevel: "finals" })];
    const m = formAndNext(fx, t, false, "sc1");
    expect(m.get("a")!.form).toEqual(["W", "D", "L"]);
    expect(m.get("a")!.next).toMatchObject({ opponent: "B", logo: "/b.png", home: false });
    expect(m.get("a")!.next!.href).toContain("round=4");
    expect(m.get("c")!.next).toBeNull();
  });
  it("keeps only the last five", () => {
    const fx = [1, 2, 3, 4, 5, 6].map((i) => g(String(i), "a", "b", i === 1 ? 0 : 1, 0, `2027-03-0${i}T00:00:00Z`, i));
    expect(formAndNext(fx, t, false, "sc1").get("a")!.form).toEqual(["W", "W", "W", "W", "W"]);
  });
});
