import { describe, it, expect } from "vitest";
import { bonusListError, bonusAttemptError, earnsBonusAttempt, pendingBonusAttempts, bonusSummary } from "@/lib/competitions/bonusGoal";
import { scoreFromEvents } from "@/lib/scoring/scorerRules";
import { FixtureMatchEventSchema } from "@/lib/db/schemas/leagueFixture.schema";

const goal = (o: object = {}) => ({ eventId: "g1", kind: "goal", teamId: "H", memberId: "a", origin: "field", ...o });

describe("bonus goal rule", () => {
  it("only open-play goals and strokes from open play earn an attempt", () => {
    expect(earnsBonusAttempt(goal())).toBe(true);
    expect(earnsBonusAttempt(goal({ kind: "penalty_stroke_goal" }))).toBe(true);
    expect(earnsBonusAttempt(goal({ origin: "penalty_corner" }))).toBe(false);
    expect(earnsBonusAttempt(goal({ kind: "penalty_stroke_goal", origin: "penalty_corner" }))).toBe(false);
    expect(earnsBonusAttempt(goal({ origin: null }))).toBe(false); // older events never earn one
  });
  it("lists goals still waiting for their attempt", () => {
    const ev = [goal(), goal({ eventId: "g2", memberId: "b" }), { eventId: "b1", kind: "bonus_miss", teamId: "H", memberId: "a", forEventId: "g1" }];
    expect(pendingBonusAttempts(ev).map((e) => e.eventId)).toEqual(["g2"]);
  });
  it("checks a new attempt", () => {
    const ev = [goal(), goal({ eventId: "g3", origin: "penalty_corner", memberId: "c" })];
    const attempt = (o: object = {}) => ({ eventId: "b1", kind: "bonus_goal", teamId: "H", memberId: "a", forEventId: "g1", ...o });
    expect(bonusAttemptError(true, attempt(), ev)).toBeNull();
    expect(bonusAttemptError(false, attempt(), ev)).toMatch(/not switched on/);
    expect(bonusAttemptError(true, attempt({ forEventId: "nope" }), ev)).toMatch(/already recorded/);
    expect(bonusAttemptError(true, attempt({ forEventId: "g3", memberId: "c" }), ev)).toMatch(/never a penalty corner/);
    expect(bonusAttemptError(true, attempt({ memberId: "b" }), ev)).toMatch(/player who scored/);
    expect(bonusAttemptError(true, attempt({ eventId: "b2" }), [...ev, attempt()])).toMatch(/already had/);
    expect(bonusAttemptError(false, goal(), ev)).toBeNull(); // not a bonus attempt
  });
  it("the bonus goal counts in the score; a miss does not; shootout goals stay apart", () => {
    const ev = [{ kind: "goal", teamId: "H" }, { kind: "bonus_goal", teamId: "H" }, { kind: "bonus_miss", teamId: "A" }, { kind: "shootout_goal", teamId: "A" }];
    expect(scoreFromEvents([...ev] as never, "H", "A")).toEqual({ home: 2, away: 0 });
    expect(bonusSummary(ev)).toEqual({ goals: 1, misses: 1 });
  });
  it("events validate: origin and forEventId only where they belong", () => {
    const base = { teamId: "H", memberId: "a" };
    expect(FixtureMatchEventSchema.safeParse({ ...base, kind: "goal", origin: "field" }).success).toBe(true);
    expect(FixtureMatchEventSchema.safeParse({ ...base, kind: "gk_save", origin: "field" }).success).toBe(false);
    expect(FixtureMatchEventSchema.safeParse({ ...base, kind: "bonus_goal", forEventId: "g1", goalkeeperMemberId: "k" }).success).toBe(true);
    expect(FixtureMatchEventSchema.safeParse({ ...base, kind: "goal", forEventId: "g1" }).success).toBe(false);
  });

  it("checks a whole list at once (the whole-list editor)", () => {
    const g = goal();
    const b = { eventId: "b1", kind: "bonus_goal", teamId: "H", memberId: "a", forEventId: "g1" };
    expect(bonusListError(true, [g, b])).toBeNull();
    expect(bonusListError(false, [g, b])).toMatch(/not switched on/);
    expect(bonusListError(true, [b])).toMatch(/already recorded/); // the goal was taken out
    expect(bonusListError(true, [goal({ origin: "penalty_corner" }), b])).toMatch(/never a penalty corner/);
    expect(bonusListError(true, [g, b, { ...b, eventId: "b2" }])).toMatch(/already had/);
    expect(bonusListError(false, [g])).toBeNull();
  });
});
