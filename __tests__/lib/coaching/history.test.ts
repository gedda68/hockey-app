import { describe, expect, it } from "vitest";
import { buildCoachingHistory, finalResult } from "@/lib/coaching/history";

const ME = "m1";
const fx = (id: string, home: string, away: string, hs: number, as: number, extra: Record<string, unknown> = {}) => ({
  fixtureId: id, homeTeamId: home, awayTeamId: away, scheduledStart: "2026-05-02T00:00:00Z", status: "completed",
  result: { resultType: "normal", homeScore: hs, awayScore: as }, resultStatus: "approved", ...extra,
});
const lu = (fixtureId: string, teamId: string, role = "Coach", memberId = ME) => ({ fixtureId, teamId, staff: [{ memberId, role }] });
const names = new Map([["t1", "Northside Men A"], ["t2", "Southside Men A"]]);

describe("finalResult", () => {
  it("counts approved results and completed games with no review state", () => {
    expect(finalResult(fx("a", "t1", "t2", 2, 1))).toEqual({ home: 2, away: 1 });
    expect(finalResult({ ...fx("a", "t1", "t2", 2, 1), resultStatus: null })).toEqual({ home: 2, away: 1 });
  });
  it("ignores drafts, rejected, abandoned, cancelled and unscored games", () => {
    expect(finalResult(fx("a", "t1", "t2", 2, 1, { resultStatus: "submitted" }))).toBeNull();
    expect(finalResult(fx("a", "t1", "t2", 2, 1, { resultStatus: "rejected" }))).toBeNull();
    expect(finalResult(fx("a", "t1", "t2", 2, 1, { status: "cancelled" }))).toBeNull();
    expect(finalResult(fx("a", "t1", "t2", 2, 1, { result: { resultType: "abandoned", homeScore: 1, awayScore: 0 } }))).toBeNull();
    expect(finalResult({ ...fx("a", "t1", "t2", 0, 0), result: { resultType: "normal" } })).toBeNull();
    expect(finalResult({ fixtureId: "a", status: "scheduled" })).toBeNull();
  });
});

describe("buildCoachingHistory", () => {
  it("counts wins, draws and losses for the side they coached, home or away", () => {
    const h = buildCoachingHistory({
      memberId: ME, teamNames: names,
      fixtures: [fx("f1", "t1", "t2", 3, 1), fx("f2", "t2", "t1", 2, 2), fx("f3", "t2", "t1", 1, 0)],
      lineups: [lu("f1", "t1"), lu("f2", "t1"), lu("f3", "t1")],
    });
    expect(h.rows).toHaveLength(1);
    expect(h.rows[0]).toMatchObject({ year: "2026", team: "Northside Men A", games: 3, wins: 1, draws: 1, losses: 1, goalsFor: 5, goalsAgainst: 4 });
    expect(h.totals).toMatchObject({ games: 3, wins: 1, winPct: 33.3, seasons: 1, teams: 1 });
  });
  it("scores a forfeit as a loss for the forfeiting side and a win for the other, without goals", () => {
    const f = fx("f1", "t1", "t2", 0, 0, { result: { resultType: "forfeit", forfeitingTeamId: "t2" } });
    expect(buildCoachingHistory({ memberId: ME, teamNames: names, fixtures: [f], lineups: [lu("f1", "t1")] }).rows[0]).toMatchObject({ games: 1, wins: 1, goalsFor: 0 });
    expect(buildCoachingHistory({ memberId: ME, teamNames: names, fixtures: [f], lineups: [lu("f1", "t2")] }).rows[0]).toMatchObject({ games: 1, losses: 1 });
  });
  it("counts a game once even if the line-up appears twice, and skips non-coaching staff and other people", () => {
    const f = fx("f1", "t1", "t2", 1, 0);
    const h = buildCoachingHistory({ memberId: ME, teamNames: names, fixtures: [f], lineups: [lu("f1", "t1"), lu("f1", "t1"), lu("f1", "t1", "Manager"), lu("f1", "t2", "Coach", "someone-else")] });
    expect(h.totals.games).toBe(1);
    expect(buildCoachingHistory({ memberId: ME, teamNames: names, fixtures: [f], lineups: [lu("f1", "t1", "Manager")] }).rows).toEqual([]);
  });
  it("lists a roster season with no games yet, and merges it with the games of the same team", () => {
    const roster = { season: "2026", teams: [{ name: "Northside Men A", coach: { memberId: ME }, assistantCoach: { memberId: "x" }, staff: [{ memberId: ME, role: "Goalkeeper coach" }] }, { name: "Northside Men B", assistantCoach: { memberId: ME } }, { name: "Women A", manager: { memberId: ME } }] };
    const h = buildCoachingHistory({ memberId: ME, teamNames: names, rosters: [roster], fixtures: [fx("f1", "t1", "t2", 1, 0)], lineups: [lu("f1", "t1")] });
    expect(h.rows.map((r) => [r.team, r.roles.join("/"), r.games])).toEqual([["Northside Men A", "Coach/Goalkeeper Coach", 1], ["Northside Men B", "Assistant Coach", 0]]);
    expect(h.rows.every((r) => r.onRoster)).toBe(true);
    expect(buildCoachingHistory({ memberId: ME, rosters: [roster] }).totals.winPct).toBeNull();
  });
  it("orders newest season first and counts seasons and teams", () => {
    const old = fx("f0", "t1", "t2", 0, 1, { scheduledStart: "2024-06-01T00:00:00Z" });
    const h = buildCoachingHistory({ memberId: ME, teamNames: names, fixtures: [fx("f1", "t1", "t2", 1, 0), old], lineups: [lu("f1", "t1"), lu("f0", "t1")] });
    expect(h.rows.map((r) => r.year)).toEqual(["2026", "2024"]);
    expect(h.totals).toMatchObject({ seasons: 2, teams: 1, games: 2 });
  });
});
