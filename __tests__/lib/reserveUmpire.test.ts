import { describe, expect, it } from "vitest";
import { DEFAULT_RULES, validRules } from "@/lib/officiating/officialRules";
import { hasReserve, isFinalsFixture, reserveRequired, reserveRequirementFor } from "@/lib/officiating/reserveRule";
import { openSlots } from "@/lib/officiating/openMatches";
import { suggestUmpires, type UmpMatch } from "@/lib/draw/umpires";

describe("reserve umpire rules", () => {
  it("is optional by default and can be required for tournaments and finals separately", () => {
    expect(reserveRequired(DEFAULT_RULES, { tournament: true, finals: true })).toBe(false);
    const t = { ...DEFAULT_RULES, reserveRequiredTournament: true };
    expect(reserveRequired(t, { tournament: true, finals: false })).toBe(true);
    expect(reserveRequired(t, { tournament: false, finals: true })).toBe(false);
    const f = { ...DEFAULT_RULES, reserveRequiredFinals: true };
    expect(reserveRequired(f, { tournament: false, finals: true })).toBe(true);
    expect(reserveRequired(f, { tournament: true, finals: false })).toBe(false);
  });
  it("saves the two options", () => {
    expect(validRules({ reserveRequiredTournament: true, reserveRequiredFinals: true })).toMatchObject({ ok: true, value: { reserveRequiredTournament: true, reserveRequiredFinals: true } });
    expect(validRules({})).toMatchObject({ value: { reserveRequiredTournament: false, reserveRequiredFinals: false } });
  });
  it("recognises finals", () => {
    expect(isFinalsFixture({ matchLevel: "finals" })).toBe(true);
    expect(isFinalsFixture({ stage: "Grand Final" })).toBe(true);
    expect(isFinalsFixture({ matchLevel: "league" })).toBe(false);
  });
  it("a reserve is a standby who has not declined, and does not count as a field umpire", () => {
    const u = [{ umpireId: "a" }, { umpireId: "b" }, { umpireId: "r", isStandby: true }];
    expect(hasReserve(u)).toBe(true);
    expect(hasReserve([{ umpireId: "r", isStandby: true, allocationStatus: "declined" }])).toBe(false);
    expect(hasReserve([{ umpireId: "a" }])).toBe(false);
    expect(openSlots(u)).toBe(0);
    expect(openSlots([{ umpireId: "a" }, { umpireId: "r", isStandby: true }])).toBe(1);
  });
  it("works out which matches need a reserve from the association's rules, tournaments and finals", async () => {
    const db = { collection: (n: string) => ({ find: () => { const rows = n === "association_official_rules" ? [{ associationId: "bha", reserveRequiredTournament: true, reserveRequiredFinals: true }] : n === "season_competitions" ? [{ seasonCompetitionId: "carnival", isTournament: true }, { seasonCompetitionId: "league" }] : []; const c = { project: () => c, limit: () => c, toArray: async () => rows }; return c; } }) } as never;
    const need = await reserveRequirementFor(db, [{ owningAssociationId: "bha", seasonCompetitionId: "carnival" }, { owningAssociationId: "gha", seasonCompetitionId: "league" }]);
    expect(need({ owningAssociationId: "bha", seasonCompetitionId: "carnival" })).toBe(true);
    expect(need({ owningAssociationId: "bha", seasonCompetitionId: "league", matchLevel: "finals" })).toBe(true);
    expect(need({ owningAssociationId: "bha", seasonCompetitionId: "league", matchLevel: "league" })).toBe(false);
    expect(need({ owningAssociationId: "gha", seasonCompetitionId: "carnival" })).toBe(false);
  });
  it("the draw fills a third slot as the reserve umpire", () => {
    const T = Date.parse("2027-03-06T08:00:00+10:00");
    const m: UmpMatch = { id: "m", start: T, end: T + 3600_000, venueId: "v", homeTeamId: "h", awayTeamId: "a", slots: 3 };
    const r = suggestUmpires([m], ["A", "B", "C"].map((id) => ({ id, name: id, tier: 1 })), { clubOf: {} });
    expect(r.suggestions.map((s) => s.umpireType)).toEqual(["Match Umpire 1", "Match Umpire 2", "Reserve Umpire"]);
    expect(r.suggestions[2].reserve).toBe(true);
  });
});
