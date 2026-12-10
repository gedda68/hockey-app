import { describe, expect, it } from "vitest";
import { isShown, loadMatchOfficials, officialGroup, officialRoleLabel } from "@/lib/data/matchOfficials";
import { shapeOfficialProfile } from "@/lib/data/publicOfficial";

describe("match officials", () => {
  it("turns stored role codes into plain labels", () => {
    expect(officialRoleLabel({ umpireType: "scoring_judge" })).toBe("Scoring judge");
    expect(officialRoleLabel({ umpireType: "technical_officer", roleKey: "table_official" })).toBe("Table official");
    expect(officialRoleLabel({ umpireType: "Match Umpire 1" })).toBe("Match Umpire 1");
  });
  it("puts on-field umpires and reserves in one group and technical officials in the other", () => {
    expect(officialGroup({ umpireType: "umpire" })).toBe("umpire");
    expect(officialGroup({ umpireType: "Match Umpire 2" })).toBe("umpire");
    expect(officialGroup({ umpireType: "Reserve Umpire" })).toBe("umpire");
    expect(officialGroup({ umpireType: "technical_officer" })).toBe("technical");
    expect(officialGroup({ umpireType: "scoring_judge" })).toBe("technical");
    expect(officialGroup({ umpireType: "umpire", roleKey: "table" })).toBe("technical");
  });
  it("hides declined appointments and slots with nobody in them", () => {
    expect(isShown({ umpireId: "M1", allocationStatus: "accepted" })).toBe(true);
    expect(isShown({ umpireId: "M1", allocationStatus: "declined" })).toBe(false);
    expect(isShown({ umpireId: "" })).toBe(false);
  });
  it("shows names, not ids, and links each to their page", async () => {
    const db = { collection: () => ({ find: () => ({ toArray: async () => [{ memberId: "MBR-1", personalInfo: { firstName: "Leonie", lastName: "Marsden" } }] }) }) } as never;
    const out = await loadMatchOfficials(db, [{ umpireId: "MBR-1", umpireType: "scoring_judge", allocationStatus: "accepted" }, { umpireId: "MBR-2", umpireType: "Match Umpire 1", allocationStatus: "declined" }]);
    expect(out).toEqual([{ memberId: "MBR-1", name: "Leonie Marsden", roleLabel: "Scoring judge", reserve: false, href: "/competitions/officials/MBR-1", group: "technical" }]);
  });
});

describe("official profile", () => {
  const fx = (id: string, umpires: Record<string, unknown>[], o: Record<string, unknown> = {}) => ({ fixtureId: id, seasonCompetitionId: "sc1", round: 2, homeTeamId: "H", awayTeamId: "A", scheduledStart: "2026-06-06T02:00:00Z", result: { homeScore: 2, awayScore: 1 }, umpires, ...o });
  const base = { memberId: "M1", name: "Debbie Mathers", photoUrl: null, teamName: (id: string) => (id === "H" ? "Home J1" : "Away J1"), comp: () => ({ competitionName: "JHL J1", season: "2026" }) };
  it("counts only matches they actually officiated, newest first", () => {
    const p = shapeOfficialProfile({ ...base, fixtures: [
      fx("f1", [{ umpireId: "M1", umpireType: "technical_officer", allocationStatus: "accepted" }]),
      fx("f2", [{ umpireId: "M1", umpireType: "technical_officer", allocationStatus: "declined" }]),
      fx("f3", [{ umpireId: "M1", umpireType: "technical_officer", attendance: "no_show" }]),
      fx("f4", [{ umpireId: "M1", umpireType: "scoring_judge" }], { scheduledStart: "2026-06-13T02:00:00Z" }),
      fx("f5", [{ umpireId: "OTHER", umpireType: "x" }]),
    ] });
    expect(p.totals).toEqual({ matches: 2, competitions: 1 });
    expect(p.recentMatches.map((m) => [m.fixtureId, m.role])).toEqual([["f4", "Scoring judge"], ["f1", "Technical officer"]]);
    expect(p.seasons[0]).toMatchObject({ matches: 2, roles: expect.arrayContaining(["Technical officer", "Scoring judge"]) });
  });
});
