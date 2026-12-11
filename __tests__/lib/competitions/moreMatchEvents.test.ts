// @vitest-environment node
import { describe, expect, it } from "vitest";
import { FixtureMatchEventSchema } from "@/lib/db/schemas/leagueFixture.schema";
import { validateMatchEventsAgainstRosters } from "@/lib/competitions/matchEventRoster";
import { computeMatchStats } from "@/lib/competitions/matchStats";
import { CARD_DURATIONS, hasDuration, isTeamEvent } from "@/lib/competitions/eventKinds";
import type { FixtureMatchEventPublic } from "@/types";

const ok = (v: unknown) => FixtureMatchEventSchema.safeParse(v).success;

describe("event kind facts", () => {
  it("knows which events belong to a team and which cards have a length", () => {
    expect(isTeamEvent("penalty_corner")).toBe(true);
    expect(isTeamEvent("long_corner")).toBe(true);
    expect(isTeamEvent("circle_entry")).toBe(false);
    expect(hasDuration("green_card")).toBe(true);
    expect(hasDuration("yellow_card")).toBe(true);
    expect(hasDuration("red_card")).toBe(false);
  });
  it("uses 2 minutes for green and 5 for yellow as the usual", () => {
    expect(CARD_DURATIONS.green_card.default).toBe(2);
    expect(CARD_DURATIONS.yellow_card.default).toBe(5);
    expect(CARD_DURATIONS.yellow_card.options).toContain(10);
  });
});

describe("long corners and circle entries", () => {
  it("accepts a long corner for a team with no player", () => {
    expect(ok({ kind: "long_corner", teamId: "H", minute: 14 })).toBe(true);
  });
  it("refuses a long corner that names a player or an outcome", () => {
    expect(ok({ kind: "long_corner", teamId: "H", memberId: "M1" })).toBe(false);
    expect(ok({ kind: "long_corner", teamId: "H", outcome: "goal" })).toBe(false);
  });
  it("needs a player for a circle entry", () => {
    expect(ok({ kind: "circle_entry", teamId: "H" })).toBe(false);
    expect(ok({ kind: "circle_entry", teamId: "H", memberId: "M1", minute: 22 })).toBe(true);
  });
});

describe("card minutes", () => {
  it("accepts minutes on green and yellow cards", () => {
    expect(ok({ kind: "green_card", teamId: "H", memberId: "M1", durationMinutes: 2 })).toBe(true);
    expect(ok({ kind: "yellow_card", teamId: "H", memberId: "M1", durationMinutes: 10 })).toBe(true);
    expect(ok({ kind: "green_card", teamId: "H", memberId: "M1", durationMinutes: null })).toBe(true);
  });
  it("refuses minutes on other events, or an impossible length", () => {
    expect(ok({ kind: "red_card", teamId: "H", memberId: "M1", durationMinutes: 5 })).toBe(false);
    expect(ok({ kind: "goal", teamId: "H", memberId: "M1", durationMinutes: 5 })).toBe(false);
    expect(ok({ kind: "yellow_card", teamId: "H", memberId: "M1", durationMinutes: 0 })).toBe(false);
    expect(ok({ kind: "yellow_card", teamId: "H", memberId: "M1", durationMinutes: 90 })).toBe(false);
  });
});

describe("rosters and statistics", () => {
  it("skips the roster check for a long corner", () => {
    const roster = new Map<string, Set<string> | null>([["H", new Set(["M1"])], ["A", new Set(["M2"])]]);
    expect(validateMatchEventsAgainstRosters([{ eventId: "e", kind: "long_corner", teamId: "H", memberId: "" }], "H", "A", roster)).toEqual({ ok: true });
  });
  it("counts long corners and circle entries for each team", () => {
    const e = (kind: string, teamId: string, i: number) => ({ eventId: `e${i}`, kind, teamId, memberId: kind === "long_corner" ? "" : "M1" }) as FixtureMatchEventPublic;
    const s = computeMatchStats([e("long_corner", "H", 1), e("circle_entry", "H", 2), e("circle_entry", "H", 3), e("circle_entry", "A", 4)], "H", "A", {});
    expect(s.rows.find((r) => r.key === "lcs")).toMatchObject({ home: 1, away: 0 });
    expect(s.rows.find((r) => r.key === "entries")).toMatchObject({ home: 2, away: 1 });
  });
});
