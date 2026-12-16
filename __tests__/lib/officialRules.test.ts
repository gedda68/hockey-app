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
    expect(validRules({ minGapMinutes: 90, enforcement: "warn" })).toEqual({ ok: true, value: { minGapMinutes: 90, tournamentExclusive: true, enforcement: "warn", reserveRequiredTournament: false, reserveRequiredFinals: false, travelGapMinutes: 0, maxVenuesPerDay: 0 } });
    expect(validRules({ minGapMinutes: 900 }).ok).toBe(false);
    expect(validRules({ enforcement: "ignore" }).ok).toBe(false);
  });
});

describe("travel between venues", () => {
  const rules = { ...DEFAULT_RULES, minGapMinutes: 120, travelGapMinutes: 30, maxVenuesPerDay: 0 }; // 30 minutes switched on for these tests
  const other = (start: string, venue: string) => ({ fixtureId: "x", seasonCompetitionId: "A", start, tournament: false, venue });
  const base = { seasonCompetitionId: "A", tournament: false };

  it("needs the extra travel time only when the venues differ", () => {
    const o = other("2027-03-06T00:00:00.000Z", "Perry Park"); // 10:00 Brisbane
    const at = "2027-03-06T02:15:00.000Z"; // 135 minutes later: past the gap, inside gap + travel
    expect(timeRuleIssues({ ...base, start: at, venue: "Perry Park", others: [o], rules })).toEqual([]);
    expect(timeRuleIssues({ ...base, start: at, venue: "Nudgee", others: [o], rules }).map((i) => i.code)).toEqual(["travel_time"]);
    expect(timeRuleIssues({ ...base, start: "2027-03-06T02:30:00.000Z", venue: "Nudgee", others: [o], rules })).toEqual([]);
  });
  it("never holds an unknown venue against anyone", () => {
    const o = other("2027-03-06T00:00:00.000Z", "Perry Park");
    expect(timeRuleIssues({ ...base, start: "2027-03-06T02:15:00.000Z", venue: null, others: [o], rules })).toEqual([]);
  });
  it("can be switched off", () => {
    const o = other("2027-03-06T00:00:00.000Z", "Perry Park");
    expect(timeRuleIssues({ ...base, start: "2027-03-06T02:15:00.000Z", venue: "Nudgee", others: [o], rules: { ...rules, travelGapMinutes: 0 } })).toEqual([]);
  });
  it("limits venues in a day when asked to", () => {
    const limited = { ...rules, maxVenuesPerDay: 2, travelGapMinutes: 0 };
    const others = [other("2027-03-06T00:00:00.000Z", "A"), other("2027-03-06T03:00:00.000Z", "B")];
    expect(timeRuleIssues({ ...base, start: "2027-03-06T06:00:00.000Z", venue: "C", others, rules: limited }).map((i) => i.code)).toEqual(["too_many_venues"]);
    expect(timeRuleIssues({ ...base, start: "2027-03-06T06:00:00.000Z", venue: "B", others, rules: limited })).toEqual([]);
  });
  it("validates the new settings", () => {
    expect(validRules({ travelGapMinutes: 500 }).ok).toBe(false);
    expect(validRules({ maxVenuesPerDay: 9 }).ok).toBe(false);
    const v = validRules({ travelGapMinutes: 45, maxVenuesPerDay: 2 });
    expect(v.ok && v.value.travelGapMinutes).toBe(45);
  });
});
