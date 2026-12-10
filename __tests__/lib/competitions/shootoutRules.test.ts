import { describe, it, expect } from "vitest";
import { evaluateShootout, expectedTeam, shootersPerSide, type ShootoutShot } from "@/lib/competitions/shootoutRules";

const H = "H", A = "A";
const seq = (teams: string[], scores: boolean[], startId = 0): ShootoutShot[] => teams.map((t, i) => ({ teamId: t, shooterId: `p${startId + i}${t}`, scored: scores[i] }));
const alt = (n: number, first = H, second = A) => Array.from({ length: n }, (_, i) => (i % 2 === 0 ? first : second));

describe("shooters", () => {
  it("5 for field, 3 for indoor", () => { expect(shootersPerSide("field")).toBe(5); expect(shootersPerSide("indoor")).toBe(3); expect(shootersPerSide(undefined)).toBe(5); });
});

describe("order", () => {
  it("the first team starts the first sudden-death pair, then the starter alternates each pair", () => {
    expect([0, 1, 10, 11, 12, 13, 14, 15].map((i) => expectedTeam(i, 5, H, A))).toEqual([H, A, H, A, A, H, H, A]);
  });
});

describe("field shootout", () => {
  it("most goals over 5 each wins", () => {
    const s = evaluateShootout(seq(alt(10), [true, false, true, true, false, false, true, true, false, false]), H, A, "field");
    expect(s).toMatchObject({ complete: true, winnerTeamId: H, scores: { home: 3, away: 2 } });
  });
  it("finishes early when one side cannot be caught", () => {
    const s = evaluateShootout(seq(alt(6), [true, false, true, false, true, false]), H, A, "field");
    expect(s.complete).toBe(true); // 3-0 after 3 each with 2 left: still catchable? 3 > 0+2
    expect(s.winnerTeamId).toBe(H);
  });
  it("level after 5 each goes straight to sudden death, one for one, starting with the team that shot first", () => {
    const set1 = seq(alt(10), [true, true, false, false, true, true, false, false, true, true]);
    const lvl = evaluateShootout(set1, H, A, "field");
    expect(lvl.complete).toBe(false);
    expect(lvl.stage).toBe("sudden_pairs");
    expect(lvl.nextTeamId).toBe(H);
  });
  it("sudden death continues while pairs are level and ends at the first pair that separates them", () => {
    const set1 = seq(alt(10), [true, true, false, false, true, true, false, false, true, true]);
    const level = evaluateShootout([...set1, ...seq([H, A], [true, true], 10)], H, A, "field");
    expect(level).toMatchObject({ complete: false, nextTeamId: A }); // the starter alternates each pair
    const done = evaluateShootout([...set1, ...seq([H, A], [true, true], 10), ...seq([A, H], [true, false], 12)], H, A, "field");
    expect(done).toMatchObject({ complete: true, winnerTeamId: A });
    const extra = evaluateShootout([...set1, ...seq([H, A], [true, false], 10), ...seq([A], [true], 20)], H, A, "field");
    expect(extra.issues[0]).toMatch(/already decided/);
  });
  it("sudden death needs players who have not shot yet", () => {
    const set1 = seq(alt(10), [true, true, false, false, true, true, false, false, true, true]);
    const repeat = evaluateShootout([...set1, { teamId: H, shooterId: "p0H", scored: true }], H, A, "field");
    expect(repeat.issues[0]).toMatch(/haven't shot yet/);
  });
  it("flags the wrong team shooting", () => {
    expect(evaluateShootout(seq([H, H], [true, true]), H, A, "field").issues[0]).toMatch(/other team/);
  });
});

describe("indoor shootout", () => {
  it("is over 3 each, then one-for-one sudden death", () => {
    const s = evaluateShootout(seq(alt(6), [true, false, true, false, false, false]), H, A, "indoor");
    expect(s).toMatchObject({ complete: true, winnerTeamId: H });
    const level = evaluateShootout(seq(alt(6), [true, true, false, false, false, false]), H, A, "indoor");
    expect(level).toMatchObject({ complete: false, stage: "sudden_pairs", nextTeamId: H });
  });
});
