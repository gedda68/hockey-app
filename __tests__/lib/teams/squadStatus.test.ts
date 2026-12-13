import { describe, it, expect } from "vitest";
import { assess, daysUntil, lineupNote, whenText } from "@/lib/teams/squadStatus";

describe("squad status", () => {
  it("is ok, tight or short against a squad of 12", () => {
    expect(assess({ squad: 16, away: 2, named: 0 })).toMatchObject({ level: "ok", available: 14, text: "14 of 16 available." });
    expect(assess({ squad: 14, away: 2, named: 0 }).level).toBe("tight");
    const s = assess({ squad: 14, away: 5, named: 0 });
    expect(s.level).toBe("short");
    expect(s.text).toMatch(/Only 9 available.*need 12.*5 marked away/);
    expect(assess({ squad: 0, away: 0, named: 0 }).text).toMatch(/No players/);
  });
  it("never goes negative", () => expect(assess({ squad: 3, away: 9, named: 0 }).available).toBe(0));
  it("counts days and words them", () => {
    expect(daysUntil("2026-12-20", "2026-12-18")).toBe(2);
    expect(whenText(0)).toBe("Today"); expect(whenText(1)).toBe("Tomorrow"); expect(whenText(4)).toBe("In 4 days");
  });
  it("nags about the squad only when the game is close or the squad is thin", () => {
    const o = assess({ squad: 15, away: 0, named: 0 });
    expect(lineupNote(o, 5)).toBeNull();
    expect(lineupNote(o, 2)).toBe("Squad not named yet");
    expect(lineupNote({ ...o, named: 9 }, 5)).toBe("Only 9 named");
    expect(lineupNote({ ...o, named: 14 }, 1)).toBeNull();
  });
});
