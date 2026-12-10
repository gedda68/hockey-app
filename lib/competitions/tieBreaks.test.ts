import { describe, it, expect } from "vitest";
import { DEFAULT_LADDER_ORDER, describeKnockoutTieBreak, matchWinner, rankByCriteria, validKnockoutTieBreak, validLadderOrder, KNOCKOUT_PRESETS } from "./tieBreaks";
import { rulesChanged } from "./settingsLock";

const row = (teamId: string, pts: number, gd: number, gf: number) => ({ teamId, pts, gd, gf });
const fx = (h: string, a: string, hs: number, as: number, extra: Record<string, unknown> = {}) => ({ homeTeamId: h, awayTeamId: a, result: { resultType: "normal", homeScore: hs, awayScore: as, ...extra } });

describe("ladder order", () => {
  it("validates", () => {
    expect(validLadderOrder(DEFAULT_LADDER_ORDER).ok).toBe(true);
    expect(validLadderOrder(["gd", "points"]).ok).toBe(false);
    expect(validLadderOrder(["points", "gd", "gd"]).ok).toBe(false);
    expect(validLadderOrder(["points", "nope"]).ok).toBe(false);
  });
  it("breaks a points and goal-difference tie by who won the meeting", () => {
    const rows = [row("a", 6, 2, 5), row("b", 6, 2, 9), row("c", 0, -4, 1)];
    const { rows: out, level } = rankByCriteria(rows, DEFAULT_LADDER_ORDER, { fixtures: [fx("a", "b", 1, 0)], shootouts: false });
    expect(out.map((r) => r.teamId)).toEqual(["a", "b", "c"]); // b has more goals, but a won their meeting
    expect(level.size).toBe(0);
  });
  it("falls to goals scored when they drew, and flags teams still level", () => {
    const rows = [row("a", 6, 2, 5), row("b", 6, 2, 9)];
    expect(rankByCriteria(rows, DEFAULT_LADDER_ORDER, { fixtures: [fx("a", "b", 1, 1)], shootouts: false }).rows.map((r) => r.teamId)).toEqual(["b", "a"]);
    const tied = rankByCriteria([row("a", 6, 2, 5), row("b", 6, 2, 5)], DEFAULT_LADDER_ORDER, { fixtures: [fx("a", "b", 1, 1)], shootouts: false });
    expect([...tied.level].sort()).toEqual(["a", "b"]);
  });
  it("head-to-head counts only the teams in the tied group, and a shootout win counts when shootouts are in use", () => {
    const rows = [row("a", 3, 0, 1), row("b", 3, 0, 1), row("c", 3, 0, 1)];
    const f = [fx("a", "b", 1, 0), fx("b", "c", 1, 0), fx("a", "c", 0, 1)];
    expect(rankByCriteria(rows, ["points", "h2h"], { fixtures: f, shootouts: false }).level.size).toBe(3); // a 1, b 1, c 1
    expect(matchWinner(fx("a", "b", 1, 1, { shootoutHomeScore: 3, shootoutAwayScore: 4 }), true)).toBe("b");
    expect(matchWinner(fx("a", "b", 1, 1, { shootoutHomeScore: 3, shootoutAwayScore: 4 }), false)).toBeNull();
    expect(matchWinner({ homeTeamId: "a", awayTeamId: "b", result: { resultType: "forfeit", forfeitingTeamId: "a" } }, false)).toBe("b");
  });
  it("without head-to-head the old order is unchanged", () => {
    const rows = [row("a", 6, 2, 5), row("b", 6, 2, 9)];
    expect(rankByCriteria(rows, ["points", "gd", "gf"], { fixtures: [fx("a", "b", 1, 0)], shootouts: false }).rows.map((r) => r.teamId)).toEqual(["b", "a"]);
  });
});

describe("drawn-final procedures", () => {
  it("every preset is valid", () => { for (const p of KNOCKOUT_PRESETS) expect(validKnockoutTieBreak(p.stages).ok, p.key).toBe(true); });
  it("rejects stages after a shootout, two shootouts, and nonsense reductions", () => {
    const so = { type: "shootout", kind: "stroke_shootout", takers: 5, suddenDeath: true } as const;
    expect(validKnockoutTieBreak([so, { type: "extra_time", minutesEachWay: 5, goldenGoal: false }]).ok).toBe(false);
    expect(validKnockoutTieBreak([so, so]).ok).toBe(false);
    expect(validKnockoutTieBreak([{ type: "reduced_extra_time", periodMinutes: 5, startPlayers: 5, removePerPeriod: 2, finalPlayers: 5 }]).ok).toBe(false);
    expect(validKnockoutTieBreak([{ type: "extra_time", minutesEachWay: 5, goldenGoal: true }, { type: "extra_time", minutesEachWay: 5, goldenGoal: false }]).ok).toBe(false);
  });
  it("describes them in words", () => {
    expect(describeKnockoutTieBreak([{ type: "extra_time", minutesEachWay: 5, goldenGoal: false }, { type: "shootout", kind: "stroke_shootout", takers: 5, suddenDeath: true }])).toBe("1. Extra time, 5 minutes each way → 2. Penalty stroke shootout: 5 taken by each team, then sudden death one each");
    expect(describeKnockoutTieBreak([{ type: "reduced_extra_time", periodMinutes: 5, startPlayers: 11, removePerPeriod: 2, finalPlayers: 3 }])).toContain("9 v 9, 7 v 7, 5 v 5, 3 v 3");
    expect(describeKnockoutTieBreak([])).toContain("organisers");
  });
});

describe("settings lock", () => {
  it("notices a change to points, tie-breaks or the final procedure only", () => {
    const base = { ladderRules: { pointsWin: 3, tieBreakers: ["points", "gd"] }, knockoutTieBreak: [] };
    expect(rulesChanged(base, { ...base, ladderRules: { ...base.ladderRules, includeAbandonedInPlayed: true } })).toBe(false);
    expect(rulesChanged(base, { ...base, ladderRules: { ...base.ladderRules, pointsWin: 4 } })).toBe(true);
    expect(rulesChanged(base, { ...base, knockoutTieBreak: [{ type: "extra_time" }] })).toBe(true);
  });
});
