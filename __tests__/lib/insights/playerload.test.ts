import { describe, expect, it } from "vitest";
import { playerLoadReport } from "@/lib/insights/playerload";
import { trendsReport } from "@/lib/insights/trends";

const g = (id: string, h: string, a: string, hs: number, as: number, round: number, extra: object = {}) => ({ fixtureId: id, seasonCompetitionId: "sc", status: "completed", homeTeamId: h, awayTeamId: a, round, result: { resultType: "normal", homeScore: hs, awayScore: as }, ...extra });

describe("playerLoadReport", () => {
  const fixtures = [1, 2, 3, 4, 5].map((i) => g(`f${i}`, "t1", "t2", 1, 0, i));
  const lineups = fixtures.map((f, i) => ({ fixtureId: f.fixtureId, teamId: "t1", players: [{ memberId: "a" }, { memberId: "b", didNotPlay: i > 0 }, { memberId: "c", didNotPlay: true }] }));
  const r = playerLoadReport({ season: "2027", fixtures, lineups, teams: new Map([["t1", { name: "Reds", club: "RC" }]]), memberName: (id) => id.toUpperCase() });
  it("counts games, heavy, light and never played", () => {
    const t = r.teams[0];
    expect(t).toMatchObject({ games: 5, players: 2, heavy: 1, light: 1, unused: 1 });
    expect(r.heaviest[0]).toMatchObject({ name: "A", played: 5, pct: 100 });
    expect(r.lightest[0]).toMatchObject({ name: "B", played: 1, pct: 20 });
    expect(r.unused[0]).toMatchObject({ name: "C", named: 5 });
  });
  it("makes no flags with too few games", () => {
    const x = playerLoadReport({ season: "2027", fixtures: fixtures.slice(0, 2), lineups: lineups.slice(0, 2), teams: new Map([["t1", { name: "Reds", club: "RC" }]]), memberName: (id) => id });
    expect(x.summary).toMatchObject({ heavy: 0, light: 0, unused: 0 });
  });
});

describe("trendsReport", () => {
  const fx = [g("1", "a", "b", 3, 0, 1), g("2", "c", "d", 1, 1, 1), g("3", "b", "c", 2, 0, 2), g("4", "a", "d", 0, 0, 2), g("5", "a", "b", 5, 0, 3, { matchLevel: "finals" })];
  const r = trendsReport({ season: "2027", fixtures: fx, names: new Map([["sc", "Div 1"]]), teamName: (id) => id.toUpperCase(), rules: new Map() });
  const c = r.competitions[0];
  it("tracks goals by round and ignores finals", () => {
    expect(c.roundNumbers).toEqual([1, 2]);
    expect(c.rounds[0]).toMatchObject({ games: 2, goalsPerGame: 2.5, drawPct: 50 });
  });
  it("tracks ladder positions and change", () => {
    const a = c.teams.find((t) => t.teamId === "a")!;
    expect(a.positions).toEqual([1, 1]);
    const b = c.teams.find((t) => t.teamId === "b")!;
    expect(b.positions[0]).toBe(4); expect(b.change).toBeLessThan(5);
  });
});
