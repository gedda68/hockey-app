import { describe, it, expect } from "vitest";
import { addPlayers, confirmProblem, confirmStage, current, cutAt, cutPlayers, eligibilityProblem, newPool, parseMax, pickTeam, setKeeper, startStage, type Pool, type PoolPlayer } from "@/lib/squads/rules";

const NOW = "2026-12-14T00:00:00Z";
const mk = (n: number, from = 1): PoolPlayer[] => Array.from({ length: n }, (_, i) => ({ memberId: `m${from + i}`, name: `Player ${from + i}`, keeper: false }));
const ok = (r: { ok: boolean; pool?: Pool; error?: string }): Pool => { if (!r.ok) throw new Error(r.error); return r.pool as Pool; };
const rep = (max?: unknown) => ok(newPool({ poolId: "p1", scopeType: "association", scopeId: "a1", name: "U16 Girls State", purpose: "rep", season: 2027, ageGroup: "Under 16", gender: "female", maxSize: max, by: "u", now: NOW }));
const training = () => ok(newPool({ poolId: "p2", scopeType: "club", scopeId: "c1", name: "Senior training", purpose: "training", season: 2027, maxSize: 40, by: "u", now: NOW }));

describe("limits are chosen, not fixed", () => {
  it("accepts any whole number or none", () => {
    expect(parseMax("")).toEqual({ ok: true, value: null });
    expect(parseMax(50)).toEqual({ ok: true, value: 50 });
    expect(parseMax(0).ok).toBe(false);
    expect(parseMax("abc").ok).toBe(false);
  });
  it("starts with any number of players when no limit is set", () => {
    const p = ok(addPlayers(rep(), mk(50)));
    expect(current(p).memberIds.length).toBe(50);
  });
  it("holds the chosen limit", () => {
    const p = training();
    expect(addPlayers(p, mk(41)).ok).toBe(false);
    expect(ok(addPlayers(p, mk(40))).stages[0].memberIds.length).toBe(40);
  });
});

describe("rep squad narrowed by trials", () => {
  it("runs 50 → 30 → final squad of 18 with 2 keepers", () => {
    let p = ok(addPlayers(rep(), mk(50)));
    expect(startStage(p, { name: "Trial 1", kind: "cut" }).ok).toBe(false); // confirm first
    p = ok(confirmStage(p, NOW));
    p = ok(startStage(p, { name: "Trial 1", kind: "cut", maxSize: 30 }));
    expect(current(p).memberIds.length).toBe(50);
    expect(confirmStage(p, NOW).ok).toBe(false); // still over 30
    p = ok(cutPlayers(p, mk(20, 31).map((x) => x.memberId)));
    p = ok(confirmStage(p, NOW));
    expect(cutAt(p, 1).length).toBe(20);
    p = ok(startStage(p, { name: "Final squad", kind: "final" }));
    expect(current(p).maxSize).toBe(18);
    expect(confirmProblem(p)).toMatch(/Cut 12 more/);
    p = ok(cutPlayers(p, mk(12, 19).map((x) => x.memberId)));
    expect(confirmProblem(p)).toMatch(/goalkeeper/);
    p = ok(setKeeper(p, "m1", true)); p = ok(setKeeper(p, "m2", true));
    expect(confirmProblem(p)).toBeNull();
    p = ok(setKeeper(p, "m3", true));
    expect(confirmProblem(p)).toMatch(/at most 2 goalkeepers/);
  });
  it("a final squad is 11 to 18 and its limit can't exceed 18", () => {
    let p = ok(confirmStage(ok(addPlayers(rep(), mk(10))), NOW));
    expect(startStage(p, { name: "x", kind: "final", maxSize: 25 }).ok).toBe(false);
    p = ok(startStage(p, { name: "Final", kind: "final" }));
    p = ok(setKeeper(p, "m1", true));
    expect(confirmProblem(p)).toMatch(/at least 11/);
  });
  it("won't change a confirmed stage or add stages after the final", () => {
    let p = ok(confirmStage(ok(addPlayers(rep(), mk(14))), NOW));
    expect(addPlayers(p, mk(1, 99)).ok).toBe(false);
    expect(cutPlayers(p, ["m1"]).ok).toBe(false);
    p = ok(setKeeper(p, "m1", true));
    p = ok(confirmStage(ok(startStage(p, { name: "Final", kind: "final" })), NOW));
    expect(startStage(p, { name: "More", kind: "cut" }).ok).toBe(false);
  });
});

describe("club training squad and weekly teams", () => {
  const base = () => { let p = ok(addPlayers(training(), mk(40))); p = ok(setKeeper(p, "m1", true)); return ok(setKeeper(p, "m2", true)); };
  it("has no cuts, only picks", () => expect(startStage(base(), { name: "x", kind: "cut" }).ok).toBe(false));
  it("picks Division 1 and Division 2 from the squad, nobody in both in a week", () => {
    let p = base();
    p = ok(pickTeam(p, { pickId: "k1", teamName: "Division 1", weekOf: "2026-12-14", memberIds: mk(16).map((x) => x.memberId), now: NOW }));
    const clash = pickTeam(p, { pickId: "k2", teamName: "Division 2", weekOf: "2026-12-14", memberIds: ["m5", "m30"], now: NOW });
    expect(clash.ok).toBe(false);
    p = ok(pickTeam(p, { pickId: "k2", teamName: "Division 2", weekOf: "2026-12-14", memberIds: mk(16, 17).map((x) => x.memberId), now: NOW }));
    expect(p.picks.length).toBe(2);
    p = ok(pickTeam(p, { pickId: "k3", teamName: "Division 2", weekOf: "2026-12-21", memberIds: mk(5).map((x) => x.memberId), now: NOW })); // next week is free
    expect(p.picks.length).toBe(3);
  });
  it("re-picking a team for the same week replaces it", () => {
    let p = base();
    p = ok(pickTeam(p, { pickId: "k1", teamName: "Division 1", weekOf: "2026-12-14", memberIds: ["m1", "m3"], now: NOW }));
    p = ok(pickTeam(p, { pickId: "k1b", teamName: "division 1", weekOf: "2026-12-14", memberIds: ["m1", "m4"], now: NOW }));
    expect(p.picks.length).toBe(1);
    expect(p.picks[0].memberIds).toEqual(["m1", "m4"]);
  });
  it("holds a picked team to 18 and 2 goalkeepers, from the squad only", () => {
    const p = base();
    expect(pickTeam(p, { pickId: "k", teamName: "D1", weekOf: "2026-12-14", memberIds: mk(19).map((x) => x.memberId), now: NOW }).ok).toBe(false);
    expect(pickTeam(p, { pickId: "k", teamName: "D1", weekOf: "2026-12-14", memberIds: ["m1", "m2", "m3"].map((id) => id), maxSize: 2, now: NOW }).ok).toBe(false);
    expect(pickTeam(p, { pickId: "k", teamName: "D1", weekOf: "2026-12-14", memberIds: ["m999"], now: NOW }).ok).toBe(false);
    const three = ok(setKeeper(p, "m3", true));
    expect(pickTeam(three, { pickId: "k", teamName: "D1", weekOf: "2026-12-14", memberIds: ["m1", "m2", "m3"], now: NOW }).ok).toBe(false);
  });
  it("lets the selectors choose a smaller team size", () => {
    expect(pickTeam(base(), { pickId: "k", teamName: "U12", weekOf: "2026-12-14", memberIds: mk(8).map((x) => x.memberId), maxSize: 7, now: NOW }).ok).toBe(false);
  });
});

describe("eligibility", () => {
  it("checks age group and gender", () => {
    const p = rep();
    expect(eligibilityProblem(p, { name: "A", dateOfBirth: "2012-05-05", gender: "Female" })).toBeNull();
    expect(eligibilityProblem(p, { name: "B", dateOfBirth: "1990-05-05", gender: "Female" })).toMatch(/not eligible for Under 16/);
    expect(eligibilityProblem(p, { name: "C", dateOfBirth: "2012-05-05", gender: "Male" })).toMatch(/women's/);
    expect(eligibilityProblem(p, { name: "D", gender: "Female" })).toMatch(/no date of birth/);
    expect(eligibilityProblem(training(), { name: "E" })).toBeNull();
  });
});
