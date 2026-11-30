import { describe, it, expect } from "vitest";
import { evaluateShootout, expectedTeam, shootersPerSide, type ShootoutShot } from "@/lib/competitions/shootoutRules";

const H = "H", A = "A";
const seq = (teams: string[], scores: boolean[], startId = 0): ShootoutShot[] => teams.map((t, i) => ({ teamId: t, shooterId: `p${startId + i}${t}`, scored: scores[i] }));
const alt = (n: number, first = H, second = A) => Array.from({ length: n }, (_, i) => (i % 2 === 0 ? first : second));

describe("shooters", () => {
  it("5 for field, 3 for indoor", () => { expect(shootersPerSide("field")).toBe(5); expect(shootersPerSide("indoor")).toBe(3); expect(shootersPerSide(undefined)).toBe(5); });
});

describe("order", () => {
  it("set 2 starts with the team that shot second; pairs then alternate the starter", () => {
    expect([0, 1, 10, 11, 20, 21, 22, 23].map((i) => expectedTeam(i, 5, H, A))).toEqual([H, A, A, H, H, A, A, H]);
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
  it("level after 5 each goes to a sudden death set where the other team starts", () => {
    const set1 = seq(alt(10), [true, true, false, false, true, true, false, false, true, true]); // 3-3? computed below
    const lvl = evaluateShootout(set1, H, A, "field");
    expect(lvl.complete).toBe(false);
    expect(lvl.stage).toBe("sudden_set2");
    expect(lvl.nextTeamId).toBe(A);
  });
  it("sudden death ends at the first pair that separates them, then rejects further shots", () => {
    const set1 = seq(alt(10), [true, true, false, false, true, true, false, false, true, true]);
    const set2 = seq([A, H, A, H], [true, true, true, false], 10);
    const s = evaluateShootout([...set1, ...set2], H, A, "field");
    expect(s).toMatchObject({ complete: true, winnerTeamId: A });
    const extra = evaluateShootout([...set1, ...set2, ...seq([A], [true], 20)], H, A, "field");
    expect(extra.issues[0]).toMatch(/already decided/);
  });
  it("after a level sudden death set, new players shoot pair by pair, starting with the original first team", () => {
    const set1 = seq(alt(10), [true, true, false, false, true, true, false, false, true, true]);
    const set2 = seq(Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? A : H)), Array(10).fill(true), 10);
    const lvl = evaluateShootout([...set1, ...set2], H, A, "field");
    expect(lvl).toMatchObject({ complete: false, stage: "sudden_pairs", nextTeamId: H });
    const done = evaluateShootout([...set1, ...set2, ...seq([H, A], [true, false], 30)], H, A, "field");
    expect(done).toMatchObject({ complete: true, winnerTeamId: H });
    const repeat = evaluateShootout([...set1, ...set2, { teamId: H, shooterId: "p0H", scored: true }], H, A, "field");
    expect(repeat.issues[0]).toMatch(/haven't shot yet/);
  });
  it("flags the wrong team shooting", () => {
    expect(evaluateShootout(seq([H, H], [true, true]), H, A, "field").issues[0]).toMatch(/other team/);
  });
});

describe("indoor shootout", () => {
  it("is over 3 each, then the same sudden death", () => {
    const s = evaluateShootout(seq(alt(6), [true, false, true, false, false, false]), H, A, "indoor");
    expect(s).toMatchObject({ complete: true, winnerTeamId: H });
    const level = evaluateShootout(seq(alt(6), [true, true, false, false, false, false]), H, A, "indoor");
    expect(level).toMatchObject({ complete: false, stage: "sudden_set2", nextTeamId: A });
  });
});
