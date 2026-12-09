import { describe, expect, it } from "vitest";
import { DEFAULT_RULES, isTournamentCompetition, timeRuleIssues, validRules } from "@/lib/officiating/officialRules";

const at = (hm: string) => `2026-06-06T${hm}:00+10:00`;
const league = (id: string, hm: string) => ({ fixtureId: id, seasonCompetitionId: "league", start: at(hm), tournament: false });
const run = (start: string, others: ReturnType<typeof league>[], extra: Partial<Parameters<typeof timeRuleIssues>[0]> = {}) =>
  timeRuleIssues({ start: at(start), seasonCompetitionId: "league", tournament: false, others, rules: DEFAULT_RULES, ...extra }).map((i) => i.code);

describe("minimum gap", () => {
  it("allows matches at least two hours apart, start to start", () => {
    expect(run("12:00", [league("a", "10:00")])).toEqual([]);
    expect(run("12:00", [league("a", "14:00")])).toEqual([]);
  });
  it("stops matches closer than that, and the same start time", () => {
    expect(run("11:00", [league("a", "10:00")])).toEqual(["too_close_to_other_match"]);
    expect(run("10:00", [league("a", "10:00")])).toEqual(["double_booked"]);
  });
  it("uses the association's own gap", () => {
    expect(run("11:00", [league("a", "10:00")], { rules: { ...DEFAULT_RULES, minGapMinutes: 45 } })).toEqual([]);
  });
});

describe("tournament exclusivity", () => {
  const tour = (id: string, hm: string) => ({ fixtureId: id, seasonCompetitionId: "carnival", start: at(hm), tournament: true });
  it("keeps a tournament official out of league matches that day, and vice versa", () => {
    expect(run("16:00", [tour("t", "09:00")])).toEqual(["tournament_exclusive"]);
    expect(timeRuleIssues({ start: at("16:00"), seasonCompetitionId: "carnival", tournament: true, others: [league("a", "09:00")], rules: DEFAULT_RULES }).map((i) => i.code)).toEqual(["tournament_exclusive"]);
  });
  it("lets the same tournament run back to back", () => {
    expect(timeRuleIssues({ start: at("10:30"), seasonCompetitionId: "carnival", tournament: true, others: [tour("t", "10:00")], rules: DEFAULT_RULES })).toEqual([]);
  });
  it("is a different day, or switched off, no problem", () => {
    expect(run("16:00", [{ ...tour("t", "09:00"), start: "2026-06-07T09:00:00+10:00" }])).toEqual([]);
    expect(run("16:00", [tour("t", "09:00")], { rules: { ...DEFAULT_RULES, tournamentExclusive: false } })).toEqual([]);
  });
});

describe("tournaments and settings", () => {
  it("recognises a tournament by flag or name", () => {
    expect(isTournamentCompetition({ isTournament: true })).toBe(true);
    expect(isTournamentCompetition({ name: "Easter Carnival 2026" })).toBe(true);
    expect(isTournamentCompetition({ name: "Premier League", isTournament: false })).toBe(false);
    expect(isTournamentCompetition(null)).toBe(false);
  });
  it("validates settings", () => {
    expect(validRules({ minGapMinutes: 90, enforcement: "warn" })).toEqual({ ok: true, value: { minGapMinutes: 90, tournamentExclusive: true, enforcement: "warn", reserveRequiredTournament: false, reserveRequiredFinals: false } });
    expect(validRules({ minGapMinutes: 900 }).ok).toBe(false);
    expect(validRules({ enforcement: "ignore" }).ok).toBe(false);
  });
});
