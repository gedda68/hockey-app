import { describe, expect, it } from "vitest";
import { cleanRules, cleanTip, DEFAULT_RULES, finalScore, resultPick, scoreTip, tipsLocked } from "@/lib/fantasy/rules";

describe("fantasy tipping rules", () => {
  it("scores a correct winner, with a bonus for the exact score, and nothing for a wrong tip", () => {
    const r = DEFAULT_RULES;
    expect(scoreTip({ pick: "home" }, { homeScore: 2, awayScore: 1 }, r)).toEqual({ points: 3, correct: true, exact: false });
    expect(scoreTip({ pick: "home", homeScore: 2, awayScore: 1 }, { homeScore: 2, awayScore: 1 }, r)).toEqual({ points: 5, correct: true, exact: true });
    expect(scoreTip({ pick: "home", homeScore: 3, awayScore: 0 }, { homeScore: 2, awayScore: 1 }, r).points).toBe(3);
    expect(scoreTip({ pick: "away" }, { homeScore: 2, awayScore: 1 }, r).points).toBe(0);
    expect(scoreTip({ pick: "draw" }, { homeScore: 1, awayScore: 1 }, r).correct).toBe(true);
    expect(resultPick(0, 0)).toBe("draw");
  });
  it("checks tips: a pick, scores as a pair, scores that agree with the pick", () => {
    expect(cleanTip({ pick: "home" }).ok).toBe(true);
    expect(cleanTip({ pick: "sideways" }).ok).toBe(false);
    expect(cleanTip({ pick: "home", homeScore: 2 }).ok).toBe(false);
    expect(cleanTip({ pick: "home", homeScore: 1, awayScore: 2 }).ok).toBe(false);
    expect(cleanTip({ pick: "draw", homeScore: 1, awayScore: 1 }).ok).toBe(true);
    expect(cleanTip({ pick: "home", homeScore: 99, awayScore: 0 }).ok).toBe(false);
  });
  it("keeps association rules within limits", () => {
    expect(cleanRules({ pointsWinner: 500, pointsExactScore: -3, lockMinutes: "x" })).toEqual({ pointsWinner: 20, pointsExactScore: 0, lockMinutes: 0 });
    expect(cleanRules(null)).toEqual(DEFAULT_RULES);
  });
  it("locks at the start, or earlier when the association says, and when there is no start", () => {
    const start = "2027-03-06T01:00:00Z";
    expect(tipsLocked(start, DEFAULT_RULES, new Date("2027-03-06T00:59:00Z"))).toBe(false);
    expect(tipsLocked(start, DEFAULT_RULES, new Date("2027-03-06T01:00:00Z"))).toBe(true);
    expect(tipsLocked(start, { ...DEFAULT_RULES, lockMinutes: 30 }, new Date("2027-03-06T00:40:00Z"))).toBe(true);
    expect(tipsLocked(null, DEFAULT_RULES, new Date("2027-03-01T00:00:00Z"))).toBe(true);
  });
  it("only counts finished games with a real result", () => {
    expect(finalScore({ status: "completed", result: { homeScore: 1, awayScore: 0 } })).toEqual({ homeScore: 1, awayScore: 0 });
    expect(finalScore({ resultStatus: "approved", result: { homeScore: 0, awayScore: 0 } })).toEqual({ homeScore: 0, awayScore: 0 });
    expect(finalScore({ status: "scheduled", result: { homeScore: 1, awayScore: 0 } })).toBeNull();
    expect(finalScore({ status: "completed", result: { homeScore: 5, awayScore: 0, resultType: "forfeit" } })).toBeNull();
    expect(finalScore({ status: "completed", result: null })).toBeNull();
  });
});

import { cleanSponsors } from "@/lib/fantasy/rules";
describe("league sponsors", () => {
  it("keeps up to three, https only, plain-text names", () => {
    const s = cleanSponsors([
      { name: "  <b>Acme</b> ", logoUrl: "https://x.com/l.png", url: "http://insecure.com" },
      { name: "", url: "https://skip.com" },
      { name: "Two", url: "javascript:alert(1)" }, { name: "Three" }, { name: "Four" },
    ]);
    expect(s.map((x) => x.name)).toEqual(["bAcme/b", "Two", "Three"]);
    expect(s[0]).toEqual({ name: "bAcme/b", logoUrl: "https://x.com/l.png" });
    expect(s[1].url).toBeUndefined();
    expect(cleanSponsors("nope")).toEqual([]);
  });
});
