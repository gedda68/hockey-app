import { describe, expect, it } from "vitest";
import { isPlayerRegistration, playerCounts } from "@/lib/finance/playerAffiliation";

const reg = (memberId: string, roleIds: string[], status = "active") => ({ memberId, roleIds, status });
const dobs = new Map<string, unknown>([["j", "2012-05-01"], ["s", "1990-05-01"], ["m", "1950-05-01"], ["x", undefined]]);

describe("player affiliation counts", () => {
  it("counts only registered players, by age on 31 December", () => {
    const c = playerCounts([reg("j", ["role-player"]), reg("s", ["role-player"]), reg("m", ["role-player"]), reg("s2", ["role-coach"]), reg("v", ["role-volunteer"])], dobs, "2026-12-31");
    expect(c).toMatchObject({ junior: 1, senior: 1, masters: 1 });
  });
  it("counts each person once even with several registrations", () => {
    expect(playerCounts([reg("s", ["role-player"]), reg("s", ["role-player"]), reg("s", ["role-junior-player"])], dobs, "2026-12-31").senior).toBe(1);
  });
  it("ignores unpaid registrations and coaches who also play are counted as players", () => {
    expect(playerCounts([reg("s", ["role-player"], "pending")], dobs, "2026-12-31").senior).toBe(0);
    expect(isPlayerRegistration(reg("s", ["role-coach", "role-player"]))).toBe(true);
    expect(isPlayerRegistration(reg("s", ["role-umpire"]))).toBe(false);
  });
  it("treats an unknown date of birth as a senior and reports it", () => {
    const c = playerCounts([reg("x", ["role-player"])], dobs, "2026-12-31");
    expect(c.senior).toBe(1);
    expect(c.unknownAge).toBe(1);
  });
});
