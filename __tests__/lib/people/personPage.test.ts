import { describe, expect, it } from "vitest";
import { buildRoles } from "@/lib/people/personPage";
import type { ProfileGame } from "@/lib/search/personProfile";
import type { OfficialMatch } from "@/lib/data/publicOfficial";

const g = (id: string, role: string, date: string, o: Partial<ProfileGame> = {}): ProfileGame => ({ fixtureId: id, date, competition: "JHL J1", season: "2026", round: 1, team: "Commercial J1", opponent: "Bulimba J1", role, score: "2–1", venue: "Chandler", ...o });
const om = (id: string, group: "umpire" | "technical", date: string, role: string): OfficialMatch => ({ fixtureId: id, dateTime: date, competitionName: "BHL 1", season: "2026", round: 3, home: "A", away: "B", homeScore: 1, awayScore: 0, role, group });

describe("person page roles", () => {
  const roles = buildRoles(
    [g("f1", "Player", "2026-06-01"), g("f2", "Player", "2026-06-08"), g("f3", "Coach", "2026-06-08"), g("f4", "Manager", "2026-06-15", { season: "2025" })],
    [om("o1", "umpire", "2026-07-01", "Match Umpire 1"), om("o2", "technical", "2026-07-02", "Scoring judge")],
  );
  it("makes one pill per role held, in a sensible order", () => {
    expect(roles.map((r) => [r.key, r.label, r.total])).toEqual([["player", "Player", 2], ["coach", "Coach", 1], ["manager", "Manager", 1], ["umpire", "Umpire", 1], ["technical", "Technical official", 1]]);
  });
  it("lists each role's matches newest first with the right detail", () => {
    expect(roles[0].matches.map((m) => m.fixtureId)).toEqual(["f2", "f1"]);
    expect(roles[4].matches[0]).toMatchObject({ title: "A v B", score: "1–0", detail: "Scoring judge" });
  });
  it("totals each role by season, competition and team", () => {
    expect(roles[0].seasons).toEqual([{ season: "2026", competition: "JHL J1", team: "Commercial J1", matches: 2 }]);
  });
  it("has no pills for someone with no roles", () => {
    expect(buildRoles([], [])).toEqual([]);
  });
});
