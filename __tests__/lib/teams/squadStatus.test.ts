import { describe, it, expect } from "vitest";
import { assess, daysUntil, isKeeperRow, lineupNote, playerStatus, squadProblem, whenText } from "@/lib/teams/squadStatus";

describe("squad status", () => {
  it("is ok above 11, tight at exactly 11, short from 7 to 10, and a forfeit under 7", () => {
    expect(assess({ squad: 16, away: 2, named: 0 })).toMatchObject({ level: "ok", available: 14, text: "14 of 16 available." });
    expect(assess({ squad: 13, away: 2, named: 0 }).level).toBe("tight");
    const s = assess({ squad: 14, away: 5, named: 0 });
    expect(s.level).toBe("short");
    expect(s.text).toMatch(/Only 9 available.*full side is 11, including a goalkeeper/);
    expect(assess({ squad: 14, away: 7, named: 0 }).level).toBe("short");
    const f = assess({ squad: 14, away: 8, named: 0 });
    expect(f.level).toBe("forfeit");
    expect(f.text).toMatch(/Fewer than 7.*forfeit/);
    expect(assess({ squad: 0, away: 0, named: 0 }).text).toMatch(/No players/);
  });
  it("needs an available goalkeeper", () => {
    const o = assess({ squad: 16, away: 0, named: 0, keepersAvailable: 0 });
    expect(o.level).toBe("short");
    expect(o.text).toMatch(/No goalkeeper available/);
    expect(assess({ squad: 16, away: 0, named: 0, keepersAvailable: 1 }).level).toBe("ok");
    expect(assess({ squad: 16, away: 0, named: 0 }).level).toBe("ok"); // keepers not known
    expect(assess({ squad: 9, away: 5, named: 0, keepersAvailable: 0 }).level).toBe("forfeit");
  });
  it("recognises goalkeepers on a roster", () => {
    expect(isKeeperRow({ roleId: "role-goalkeeper" })).toBe(true);
    expect(isKeeperRow({ position: "Goal Keeper" })).toBe(true);
    expect(isKeeperRow({ position: "GK" })).toBe(true);
    expect(isKeeperRow({ position: "Midfield" })).toBe(false);
  });
  it("limits a match squad to 18 with at most 2 goalkeepers", () => {
    const n = (c: number, gk = 0) => Array.from({ length: c }, (_, i) => ({ isGoalkeeper: i < gk }));
    expect(squadProblem(n(18, 2))).toBeNull();
    expect(squadProblem(n(19))).toMatch(/at most 18/);
    expect(squadProblem(n(14, 3))).toMatch(/at most 2 goalkeepers/);
  });
  it("adds who has answered when the squad was asked", () => {
    const o = assess({ squad: 15, away: 1, named: 0, answers: { confirmed: 8, maybe: 2, waiting: 4 } });
    expect(o.text).toBe("14 of 15 available. 8 confirmed, 2 maybe, 4 yet to answer.");
  });
  it("gives each player one status", () => {
    const away = new Set(["a"]);
    expect(playerStatus(away, "in", "a")).toBe("away");
    expect(playerStatus(away, "out", "b")).toBe("out");
    expect(playerStatus(away, null, "c")).toBe("waiting");
    expect(playerStatus(away, "maybe", "d")).toBe("maybe");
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
    expect(lineupNote({ ...o, named: 9 }, 5)).toBe("Only 9 named. A side is 11.");
    expect(lineupNote({ ...o, named: 14 }, 1)).toBeNull();
  });
});
