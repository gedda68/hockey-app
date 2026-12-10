import { describe, expect, it } from "vitest";
import { countGames, mostGamesReport, topMemberIds } from "@/lib/insights/mostgames";

const teams = new Map([["t1", { name: "MHL 3", club: "Commercial" }], ["t2", { name: "MHL 5", club: "Commercial" }], ["t3", { name: "WHL 1", club: "Bulimba" }]]);
const fx = (id: string, extra: object = {}) => ({ fixtureId: id, status: "completed", result: { resultType: "normal" }, ...extra });
const lu = (fixtureId: string, teamId: string, ...players: Array<string | [string, boolean]>) => ({ fixtureId, teamId, players: players.map((p) => (Array.isArray(p) ? { memberId: p[0], didNotPlay: p[1] } : { memberId: p })) });

describe("most games in a year", () => {
  const fixtures = [fx("f1"), fx("f2"), fx("f3"), fx("f4", { status: "scheduled" }), fx("f5", { result: { resultType: "forfeit" } })];
  const lineups = [lu("f1", "t1", "a", "b", ["c", true]), lu("f2", "t1", "a", "b"), lu("f3", "t1", "a"), lu("f2", "t2", "a"), lu("f4", "t1", "a", "b"), lu("f5", "t1", "a", "b"), lu("f1", "t3", "d")];
  const cur = countGames({ fixtures, lineups, teams });
  it("counts completed, normal games a member actually played", () => {
    expect(cur.matches).toBe(3);
    expect(cur.byMember.get("b")!.fixtures.size).toBe(2);
    expect(cur.byMember.has("c")).toBe(false);
  });
  it("counts a game once even when named for two teams in it", () => {
    expect(cur.byMember.get("a")!.fixtures.size).toBe(3);
    expect([...cur.byMember.get("a")!.teams].sort()).toEqual(["MHL 3", "MHL 5"]);
  });
  it("ranks, shares ranks on ties, and shows the year before for comparison", () => {
    const prev = countGames({ fixtures: [fx("g1"), fx("g2")], lineups: [lu("g1", "t1", "a", "b"), lu("g2", "t1", "a")], teams });
    const r = mostGamesReport({ year: "2027", current: cur, previous: prev, memberName: (id) => `M-${id}` });
    expect(r.top.map((x) => [x.name, x.games, x.rank])).toEqual([["M-a", 3, 1], ["M-b", 2, 2], ["M-d", 1, 3]]);
    expect(r.top[0].share).toBe(100);
    expect(r.totals).toMatchObject({ year: "2027", matches: 3, players: 3, appearances: 6, avgPerPlayer: 2, mostGames: 3 });
    expect(r.previous).toMatchObject({ year: "2026", matches: 2, players: 2, appearances: 3 });
    expect(r.change).toMatchObject({ matches: 50, players: 50, appearances: 100 });
  });
  it("keeps only the top 25 and finds their ids first", () => {
    const many = countGames({ fixtures: [fx("f1")], lineups: [lu("f1", "t1", ...Array.from({ length: 30 }, (_, i) => `p${i}`))], teams });
    expect(topMemberIds(many)).toHaveLength(25);
    const r = mostGamesReport({ year: "2027", current: many, previous: null, memberName: (i) => i });
    expect(r.top).toHaveLength(25);
    expect(r.top.every((x) => x.rank === 1)).toBe(true);
    expect(r.previous).toBeNull();
    expect(r.notes.some((n) => n.includes("level"))).toBe(true);
  });
});
