import { describe, expect, it } from "vitest";
import { evaluateFixtureUmpireAssignments } from "@/lib/officiating/umpireCoiAndAvailability";

type Row = Record<string, unknown>;
type Chain = { project: () => Chain; limit: () => Chain; sort: () => Chain; toArray: () => Promise<Row[]> };
function db(fixtures: Row[], comps: Row[], rules: Row | null = null) {
  return {
    collection: (n: string) => ({
      find: () => { const rows = n === "league_fixtures" ? fixtures : n === "season_competitions" ? comps : []; const c: Chain = { project: () => c, limit: () => c, sort: () => c, toArray: async () => rows }; return c; },
      findOne: async () => (n === "association_official_rules" ? rules : null),
    }),
  } as never;
}
const slot = { umpireType: "umpire", umpireId: "u1", allocationStatus: "accepted" };
const input = (extra: Row = {}) => ({ associationId: "bha", homeTeamId: "h", awayTeamId: "a", proposedUmpires: [{ umpireType: "umpire", umpireId: "u1" }], scheduledStart: "2026-06-06T12:00:00+10:00", fixtureId: "f-new", seasonCompetitionId: "league", ...extra });
const other = (hm: string, comp = "league") => ({ fixtureId: "f-old", seasonCompetitionId: comp, scheduledStart: `2026-06-06T${hm}:00+10:00`, umpires: [slot] });

describe("official rules in the allocation check", () => {
  it("blocks an official who is on another match too close by", async () => {
    const { slots } = await evaluateFixtureUmpireAssignments(db([other("11:00")], [{ seasonCompetitionId: "league" }]), input());
    expect(slots[0].blockingIssues.map((i) => i.code)).toEqual(["too_close_to_other_match"]);
  });
  it("only warns when the association chose warn", async () => {
    const { slots } = await evaluateFixtureUmpireAssignments(db([other("11:00")], [{ seasonCompetitionId: "league" }], { minGapMinutes: 120, enforcement: "warn" }), input());
    expect(slots[0].blockingIssues).toEqual([]);
    expect(slots[0].warnings.map((i) => i.code)).toContain("too_close_to_other_match");
  });
  it("keeps a tournament official out of a league match that day", async () => {
    const { slots } = await evaluateFixtureUmpireAssignments(db([other("08:00", "carnival")], [{ seasonCompetitionId: "league" }, { seasonCompetitionId: "carnival", isTournament: true }]), input());
    expect(slots[0].blockingIssues.map((i) => i.code)).toEqual(["tournament_exclusive"]);
  });
  it("is fine when they are free", async () => {
    const { slots } = await evaluateFixtureUmpireAssignments(db([other("09:00")], [{ seasonCompetitionId: "league" }]), input());
    expect(slots[0].blockingIssues.map((i) => i.code)).not.toContain("too_close_to_other_match");
  });
});
