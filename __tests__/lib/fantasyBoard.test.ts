import { describe, expect, it } from "vitest";
import { groupNameProblem, newGroupCode, normaliseCode, rankRows } from "@/lib/fantasy/board";

const row = (nickname: string, points: number, correct = 0, exact = 0) => ({ fanId: nickname, nickname, points, correct, exact, tipped: 10 });

describe("fantasy leaderboard", () => {
  it("ranks by points, then correct tips, then exact scores; level people share a rank", () => {
    const r = rankRows([row("bea", 10, 3, 1), row("amy", 12, 4, 0), row("cal", 10, 3, 1), row("dee", 10, 4, 0), row("eve", 3)]);
    expect(r.map((x) => [x.nickname, x.rank])).toEqual([["amy", 1], ["dee", 2], ["bea", 3], ["cal", 3], ["eve", 5]]);
  });
  it("copes with nobody", () => expect(rankRows([])).toEqual([]));
});

describe("private groups", () => {
  it("makes 8-character codes without look-alike characters, and cleans what people type", () => {
    for (let i = 0; i < 50; i++) expect(newGroupCode()).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    expect(normaliseCode(" ab-cd 23 ")).toBe("ABCD23");
  });
  it("keeps group names clean", () => {
    expect(groupNameProblem("Friday Night Tipsters")).toBeNull();
    expect(groupNameProblem("ab")).not.toBeNull();
    expect(groupNameProblem("<script>")).not.toBeNull();
    expect(groupNameProblem("Fuck Club")).not.toBeNull();
  });
});
