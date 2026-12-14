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

import { roleCounts } from "@/lib/finance/playerAffiliation";
import { cleanRoleFees, defaultRoleFees, roleFeeCents, roleKindOf } from "@/lib/finance/affiliation";

describe("role fees", () => {
  it("recognises the charged roles and ignores the rest", () => {
    expect(["role-coach", "role-head-coach", "role-team-manager", "role-physio", "role-umpire", "role-technical-official", "role-scorer"].map(roleKindOf)).toEqual(["coach", "coach", "manager", "physio", "umpire", "technical", "technical"]);
    expect(["role-player", "role-volunteer", "role-club-member", "role-junior-player"].map(roleKindOf)).toEqual([null, null, null, null]);
  });
  it("counts non-players once per role, and never someone who also plays", () => {
    const c = roleCounts([
      reg("a", ["role-coach"]), reg("a", ["role-coach"]), reg("b", ["role-coach", "role-team-manager"]),
      reg("c", ["role-player", "role-coach"]), reg("d", ["role-umpire"]), reg("e", ["role-volunteer"]), reg("f", ["role-physio"], "pending"),
    ]);
    expect(c).toEqual({ coach: 2, manager: 1, physio: 0, umpire: 1, technical: 0 });
  });
  it("starts every role at $20 and takes valid edits", () => {
    expect(cleanRoleFees(undefined)).toEqual(defaultRoleFees());
    expect(cleanRoleFees({ coachCents: 3000, umpireCents: -5, physioCents: "x" })).toMatchObject({ coachCents: 3000, umpireCents: 2000, physioCents: 2000 });
    expect(roleFeeCents({ coach: 2, manager: 1, physio: 0, umpire: 1, technical: 0 }, { ...defaultRoleFees(), coachCents: 3000 })).toBe(6000 + 2000 + 2000);
  });
});
