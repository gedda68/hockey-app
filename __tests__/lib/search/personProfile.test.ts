import { describe, expect, it } from "vitest";
import { loadPersonProfile, shapeProfile } from "@/lib/search/personProfile";

const fx = (id: string, o: Record<string, unknown> = {}) => ({ fixtureId: id, seasonCompetitionId: "sc1", homeTeamId: "T-CHC", awayTeamId: "T-OPP", scheduledStart: "2026-06-06T02:00:00Z", round: 3, venueName: "Chandler", result: { homeScore: 3, awayScore: 1 }, ...o });
const base = { memberId: "M1", name: "Ged Aitchison", teams: ["Commercial J1"], hasPlayerPage: false, teamName: (id: string) => ({ "T-CHC": "Commercial J1", "T-OPP": "Bulimba J1" } as Record<string, string>)[id] ?? id, compOf: () => ({ competition: "Brisbane J1", season: "2026" }) };

describe("person profile", () => {
  it("shows a coach's matches with the score from their own team's side", () => {
    const p = shapeProfile({ ...base,
      lineups: [{ fixtureId: "f1", teamId: "T-CHC", players: [], staff: [{ memberId: "M1", role: "Coach" }] }, { fixtureId: "f2", teamId: "T-CHC", players: [], staff: [{ memberId: "M1", role: "Coach" }] }],
      fixtureById: new Map([["f1", fx("f1")], ["f2", fx("f2", { homeTeamId: "T-OPP", awayTeamId: "T-CHC", scheduledStart: "2026-06-13T02:00:00Z", result: { homeScore: 0, awayScore: 2 } })]]) });
    expect(p.totals).toEqual({ played: 0, coached: 2 });
    expect(p.games.map((g) => [g.role, g.team, g.opponent, g.score])).toEqual([["Coach", "Commercial J1", "Bulimba J1", "2–0"], ["Coach", "Commercial J1", "Bulimba J1", "3–1"]]);
    expect(p.seasons).toEqual([{ season: "2026", competition: "Brisbane J1", team: "Commercial J1", played: 0, coached: 2, roles: ["Coach"] }]);
  });
  it("counts a player's games but not ones they were named for and never played", () => {
    const p = shapeProfile({ ...base,
      lineups: [{ fixtureId: "f1", teamId: "T-CHC", players: [{ memberId: "M1" }], staff: [] }, { fixtureId: "f2", teamId: "T-CHC", players: [{ memberId: "M1", didNotPlay: true }], staff: [] }],
      fixtureById: new Map([["f1", fx("f1")], ["f2", fx("f2")]]) });
    expect(p.totals.played).toBe(1);
  });
  it("leaves out matches that are not in the published list", () => {
    const p = shapeProfile({ ...base, lineups: [{ fixtureId: "hidden", teamId: "T-CHC", players: [{ memberId: "M1" }], staff: [] }], fixtureById: new Map() });
    expect(p.games).toEqual([]);
  });
  it("shows nothing for a member who does not exist", async () => {
    const db = { collection: () => ({ findOne: async () => null }) } as never;
    expect(await loadPersonProfile(db, "nobody", null)).toBeNull();
  });
});
