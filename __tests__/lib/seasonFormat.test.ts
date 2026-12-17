import { describe, it, expect } from "vitest";
import { finalsPlanFor, finalsPlan, finalsQualifiers, placeFinals } from "@/lib/draw/finals";
import { describeSeasonFormat, finalsProblem, readSeasonFormat, seasonLength } from "@/lib/competitions/seasonFormat";

describe("finals formats", () => {
  it("automatic keeps the old behaviour", () => {
    expect(finalsPlan(10).qualifiers).toBe(5);
    expect(finalsPlan(10).games).toHaveLength(6);
    expect(finalsPlan(8).qualifiers).toBe(4);
    expect(finalsPlan(8).games).toHaveLength(4);
  });
  it("top 4 semi-finals is 1v4, 2v3, then the grand final", () => {
    const p = finalsPlanFor(8, { style: "series", template: "top4_semis" })!;
    expect(p.games.map((g) => g.name)).toEqual(["Semi Final 1", "Semi Final 2", "Grand Final"]);
    expect(p.games[0].home).toEqual({ kind: "pos", pos: 1 });
    expect(p.games[0].away).toEqual({ kind: "pos", pos: 4 });
    expect(p.games[2].grandFinal).toBe(true);
    expect(p.weeks).toBe(2);
  });
  it("top 6 gives 1st and 2nd the first-week bye and has one grand final", () => {
    const p = finalsPlanFor(12, { style: "series", template: "top6" })!;
    expect(p.qualifiers).toBe(6);
    expect(p.byes.map((b) => b.pos)).toEqual([1, 2]);
    expect(p.games.filter((g) => g.grandFinal)).toHaveLength(1);
    expect(p.games.filter((g) => g.week === 1)).toHaveLength(2);
  });
  it("every game only uses earlier games", () => {
    for (const t of ["top2", "top3", "top4_semis", "top4_page", "top5", "top6"] as const) {
      const p = finalsPlanFor(12, { style: "series", template: t })!;
      for (const g of p.games) for (const s of [g.home, g.away]) if (s.kind === "winner" || s.kind === "loser") expect(p.games.find((x) => x.game === s.game)!.week).toBeLessThan(g.week);
      expect(p.games.filter((g) => g.grandFinal)).toHaveLength(1);
    }
  });
  it("placing games pair 1v2, 3v4 on one day, and drop an odd team", () => {
    const p = finalsPlanFor(9, { style: "placings", places: 8 })!;
    expect(p.qualifiers).toBe(8);
    expect(p.weeks).toBe(1);
    expect(p.games.map((g) => [g.home, g.away].map((s) => (s as { pos: number }).pos))).toEqual([[1, 2], [3, 4], [5, 6], [7, 8]]);
    expect(p.games[0].name).toBe("Grand Final");
    expect(p.games[1].name).toBe("3rd and 4th place");
    expect(finalsPlanFor(5, { style: "placings", places: 8 })!.qualifiers).toBe(4);
  });
  it("no finals gives no plan", () => {
    expect(finalsPlanFor(10, { style: "none" })).toBeNull();
    expect(finalsQualifiers(10, { style: "none" })).toBe(0);
  });
  it("places the games of a chosen format", () => {
    const r = placeFinals([{ id: "d", teamCount: 8, grandFinalDate: "2027-08-28", startTime: "09:00", endTime: "17:00", finals: { style: "series", template: "top4_semis" } }],
      { pitches: [{ pitchId: "p1", venueId: "v", venueName: "V" }, { pitchId: "p2", venueId: "v", venueName: "V" }], matchMinutes: 60, gapMinutes: 10 });
    expect(r.placed).toHaveLength(3);
    expect(r.placed.map((p) => p.date)).toEqual(["2027-08-21", "2027-08-21", "2027-08-28"]);
  });
});

describe("season length", () => {
  it("counts rounds from the teams and times they meet", () => {
    expect(seasonLength(8, null)).toEqual({ legs: 2, rounds: 14 });
    expect(seasonLength(6, null)).toEqual({ legs: 3, rounds: 15 });
    expect(seasonLength(7, 1)).toEqual({ legs: 1, rounds: 7 });
  });
  it("describes the format and flags too few teams", () => {
    expect(describeSeasonFormat(10, { legs: 2, finals: { style: "series", template: "top6" } })).toBe("Teams meet twice (18 rounds), then finals for the top 6.");
    expect(finalsProblem(5, { style: "series", template: "top6" })).toMatch(/at least 6/);
    expect(finalsProblem(0, { style: "series", template: "top6" })).toBeNull();
  });
  it("reads anything odd as automatic", () => {
    expect(readSeasonFormat({ legs: 9 })).toEqual({ legs: null, finals: null });
    expect(readSeasonFormat(undefined)).toEqual({ legs: null, finals: null });
  });
});
