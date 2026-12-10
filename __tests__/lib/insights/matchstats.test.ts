import { describe, expect, it } from "vitest";
import { matchStatsReport } from "@/lib/insights/matchstats";

const fx = (id: string, sc: string, events: object[], h = 2, a = 1) => ({ fixtureId: id, seasonCompetitionId: sc, status: "completed", result: { resultType: "normal", homeScore: h, awayScore: a }, matchEvents: events });
const base = { season: "2027", names: new Map([["sc1", "U12 Girls"]]), memberName: (id: string) => `P-${id}`, teamName: (id: string) => `T-${id}` };

describe("matchStatsReport", () => {
  it("converts penalty corners per division and team", () => {
    const r = matchStatsReport({ ...base, fixtures: [fx("f1", "sc1", [{ kind: "goal", memberId: "m1", teamId: "a", notes: "Penalty corner" }, { kind: "goal", memberId: "m2", teamId: "a" }])],
      teamStats: [{ fixtureId: "f1", teamId: "a", penaltyCornersAwarded: { total: 4, byPeriod: [] } }, { fixtureId: "f1", teamId: "b", penaltyCornersAwarded: { total: 1, byPeriod: [] } }], rounds: [] });
    const d = r.divisions[0];
    expect(d.pcAwarded).toBe(5); expect(d.pcGoals).toBe(1); expect(d.pcConversionPct).toBe(20);
    expect(d.pcByTeam[0]).toMatchObject({ teamId: "a", conversionPct: 25 });
    expect(d.topScorers[0].goals).toBe(1);
  });
  it("shows no conversion when corners were not recorded", () => {
    const r = matchStatsReport({ ...base, fixtures: [fx("f1", "sc1", [{ kind: "goal", memberId: "m1", teamId: "a", notes: "penalty corner" }])], teamStats: [], rounds: [] });
    expect(r.divisions[0].pcConversionPct).toBeNull();
    expect(r.divisions[0].pcGoals).toBe(0);
  });
  it("adds team and umpire vote points and keeps the top ten", () => {
    const tally = (id: string, points: number) => ({ memberId: id, points, firsts: 1 });
    const rounds = [{ seasonCompetitionId: "sc1", status: "closed", kind: "team", teamName: "Reds", tally: [tally("m1", 3), tally("m2", 2)] }, { seasonCompetitionId: "sc1", status: "closed", kind: "officials", tally: [tally("m2", 3), ...Array.from({ length: 12 }, (_, i) => tally(`x${i}`, 1))], candidates: [] }];
    const d = matchStatsReport({ ...base, fixtures: [fx("f1", "sc1", [])], teamStats: [], rounds }).divisions[0];
    expect(d.topVotes).toHaveLength(10);
    expect(d.topVotes[0]).toMatchObject({ memberId: "m2", points: 5 });
  });
  it("counts penalty strokes, goalkeeper saves and cards by team", () => {
    const ev = [
      { kind: "penalty_stroke_goal", memberId: "m1", teamId: "a" }, { kind: "penalty_stroke_miss", memberId: "m3", teamId: "a" }, { kind: "penalty_stroke_miss", memberId: "m4", teamId: "b" },
      { kind: "gk_save", memberId: "k1", teamId: "b" }, { kind: "gk_save", memberId: "k1", teamId: "b" }, { kind: "gk_save", memberId: "k2", teamId: "a" },
      { kind: "yellow_card", memberId: "m1", teamId: "a" }, { kind: "red_card", memberId: "m4", teamId: "b" }, { kind: "green_card", memberId: "m4", teamId: "b" },
    ];
    const d = matchStatsReport({ ...base, fixtures: [fx("f1", "sc1", ev)], teamStats: [], rounds: [] }).divisions[0];
    expect(d.strokes).toMatchObject({ taken: 3, goals: 1, conversionPct: 33.3 });
    expect(d.strokes.byTeam[0]).toMatchObject({ teamId: "a", taken: 2, goals: 1, conversionPct: 50 });
    expect(d.saves).toBe(3);
    expect(d.topKeepers[0]).toMatchObject({ memberId: "k1", saves: 2, teamName: "T-b" });
    expect(d.cardsByTeam[0]).toMatchObject({ teamId: "b", green: 1, yellow: 0, red: 1 });
  });
  it("summarises tournaments, counting forfeits apart", () => {
    const r = matchStatsReport({ ...base, fixtures: [], teamStats: [], rounds: [], tournaments: [{ id: "t", name: "State champs", fixtures: [{ status: "completed", result: { resultType: "normal", homeScore: 3, awayScore: 3, shootoutHomeScore: 2, shootoutAwayScore: 1 } }, { status: "completed", result: { resultType: "forfeit" } }] }] });
    expect(r.tournaments[0]).toMatchObject({ games: 1, goals: 6, shootouts: 1, forfeits: 1, drawnPct: 100 });
  });
});
