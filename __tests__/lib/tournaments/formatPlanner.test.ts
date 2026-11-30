import { describe, it, expect } from "vitest";
import { divisionsForDraw, placeTeams, seedOrder, suggestFormats, validatePlacement } from "@/lib/tournaments/formatPlanner";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `e${i + 1}`);

describe("suggestFormats", () => {
  it("12 teams: one pool of 12 is too big; 2 pools of 6, 3 of 4, 4 of 3 and divisions all work", () => {
    const o = suggestFormats(12);
    const labels = o.map((x) => x.label);
    expect(labels).toContain("2 pools of 6");
    expect(labels).toContain("3 pools of 4");
    expect(labels).toContain("4 pools of 3");
    expect(o.find((x) => x.id === "d1p1")).toBeUndefined();
    expect(o.find((x) => x.id === "d2p2")).toMatchObject({ divisions: 2, poolSizes: [[3, 3], [3, 3]], totalPoolGames: 12 });
  });
  it("counts games and rounds, and warns on uneven pools", () => {
    const six = suggestFormats(12).find((x) => x.id === "d1p2");
    expect(six).toMatchObject({ gamesPerTeam: { min: 5, max: 5 }, totalPoolGames: 30, poolRounds: 5 });
    const odd = suggestFormats(11).find((x) => x.id === "d1p2");
    expect(odd?.poolSizes).toEqual([[6, 5]]);
    expect(odd?.warnings[0]).toMatch(/not all the same size/);
  });
  it("small and invalid counts", () => {
    expect(suggestFormats(2)).toEqual([]);
    expect(suggestFormats(3)[0]).toMatchObject({ id: "d1p1", gamesPerTeam: { min: 2, max: 2 } });
    expect(suggestFormats(1.5)).toEqual([]);
  });
  it("prefers fewer divisions and pools near five teams", () => { expect(suggestFormats(10)[0].id).toBe("d1p2"); });
});

describe("seeding", () => {
  const entries = [{ entryId: "e1", canonicalId: "A", name: "A" }, { entryId: "e2", canonicalId: "B", name: "B" }, { entryId: "e3", canonicalId: "C", name: "C" }, { entryId: "e4", canonicalId: "D", name: "D" }];
  it("prior placings first, new teams last in entry order", () => {
    expect(seedOrder(entries, { B: 1, A: 2 })).toEqual({ order: ["e2", "e1", "e3", "e4"], newEntryIds: ["e3", "e4"] });
  });
  it("with no prior year everyone is simply in entry order and none is marked new", () => {
    expect(seedOrder(entries, null)).toEqual({ order: ["e1", "e2", "e3", "e4"], newEntryIds: [] });
  });
});

describe("placement", () => {
  it("snakes seeds across pools in a single division", () => {
    const p = placeTeams(ids(8), { poolSizes: [[4, 4]] });
    expect(p.divisions[0].pools.map((x) => x.entryIds)).toEqual([["e1", "e4", "e5", "e8"], ["e2", "e3", "e6", "e7"]]);
  });
  it("divisions take consecutive blocks, so new teams fall into the lowest division", () => {
    const p = placeTeams(ids(12), { poolSizes: [[3, 3], [3, 3]] });
    expect(p.divisions.map((d) => d.divisionId)).toEqual(["div-1", "div-2"]);
    expect(p.divisions[0].pools.flatMap((x) => x.entryIds).sort()).toEqual(ids(6).sort());
    expect(p.divisions[1].pools.flatMap((x) => x.entryIds).sort()).toEqual(["e10", "e11", "e12", "e7", "e8", "e9"]);
  });
  it("validates an adjusted layout", () => {
    const p = placeTeams(ids(8), { poolSizes: [[4, 4]] });
    expect(validatePlacement(p, ids(8))).toBeNull();
    expect(validatePlacement(p, ids(9))).toMatch(/Every entered team/);
    const moved = structuredClone(p); moved.divisions[0].pools[1].entryIds.push(moved.divisions[0].pools[0].entryIds[0]);
    expect(validatePlacement(moved, ids(8))).toMatch(/more than one pool/);
    const small = structuredClone(p); small.divisions[0].pools[0].entryIds = ["e1", "e2"];
    expect(validatePlacement(small, ids(8))).toMatch(/fewer than 3/);
  });
  it("draw divisions leave finals undecided", () => {
    const d = divisionsForDraw(placeTeams(ids(6), { poolSizes: [[6]] }));
    expect(d[0]).toMatchObject({ divisionId: "main", poolPhase: "single_pool_round_robin", afterPools: "undecided" });
  });
});
