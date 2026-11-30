import { describe, it, expect } from "vitest";
import { nextSeason, nextSeasonFees, nextSeasonCompetitionDoc, nextSeasonTeamDoc, planCompetition, planTierMoves, renameForSeason, DEFAULT_OPTION } from "@/lib/season/rollover";

describe("basics", () => {
  it("next season and renaming", () => {
    expect(nextSeason("2026")).toBe("2027"); expect(nextSeason("2026/27")).toBeNull();
    expect(renameForSeason("2026 Men's Premier", "2026", "2027")).toBe("2027 Men's Premier");
    expect(renameForSeason(undefined, "2026", "2027")).toBeUndefined();
  });
  it("fees go up by a percentage, leave existing entries and skip other years", () => {
    const sched = [{ role: "player", seasonYear: "2026", amountCents: 12000 }, { role: "coach", seasonYear: "2026", amountCents: 5000 }, { role: "coach", seasonYear: "2027", amountCents: 5500 }, { role: "umpire", seasonYear: "2025", amountCents: 1 }];
    const r = nextSeasonFees(sched, "2026", "2027", 3.5);
    expect(r.add).toEqual([{ role: "player", seasonYear: "2027", amountCents: 12420 }]);
    expect(r.skipped).toBe(1);
    expect(nextSeasonFees(null, "2026", "2027", 5).add).toEqual([]);
  });
});

describe("promotion and relegation", () => {
  const tiers = ["d1", "d2", "d3"];
  const ladder = ["a", "b", "c", "d", "e", "f", "g", "h", "i"];
  const div: Record<string, string> = { a: "d1", b: "d1", c: "d1", d: "d2", e: "d2", f: "d2", g: "d3", h: "d3", i: "d3" };
  const by = (m: ReturnType<typeof planTierMoves>) => Object.fromEntries(m.map((x) => [x.teamId, `${x.outcome}:${x.toDivisionId}`]));
  it("top of each division up, bottom down, the top and bottom divisions don't overflow", () => {
    expect(by(planTierMoves(tiers, ladder, div, 1, 1))).toEqual({
      a: "same:d1", b: "same:d1", c: "relegated:d2", d: "promoted:d1", e: "same:d2", f: "relegated:d3", g: "promoted:d2", h: "same:d3", i: "same:d3",
    });
  });
  it("never moves more teams than a division has, or one team both ways", () => {
    const m = by(planTierMoves(["d1", "d2"], ["a", "b", "c"], { a: "d1", b: "d2", c: "d2" }, 5, 5));
    expect(m).toEqual({ a: "relegated:d2", b: "promoted:d1", c: "promoted:d1" });
  });
  it("zero moves nothing", () => { expect(planTierMoves(tiers, ladder, div, 0, 0).every((x) => x.outcome === "same")).toBe(true); });
});

describe("competition plan", () => {
  const sc = { seasonCompetitionId: "sc-prem-2026", season: "2026", displayName: "2026 Premier", divisions: [{ divisionId: "d1" }, { divisionId: "d2" }], blockoutPeriods: [{ x: 1 }], status: "published" };
  const teams = [{ teamId: "t1-2026", clubId: "c", name: "A", competitionDivisionId: "d1", roster: [{ memberId: "m" }], canonicalTeamId: "t1" }, { teamId: "t2-2026", clubId: "c", name: "B", competitionDivisionId: "d2", roster: [] }];
  it("same divisions keeps everything and flags nothing", () => {
    const p = planCompetition(sc, teams, ["t1-2026", "t2-2026"], "2026", "2027", DEFAULT_OPTION, new Set(), "Premier");
    expect(p.toSeasonCompetitionId).toBe("sc-prem-2027");
    expect(p.teams.map((t) => `${t.newTeamId}:${t.toDivisionId}`)).toEqual(["t1-2027:d1", "t2-2027:d2"]);
    expect(p.exists).toBe(false); expect(p.entryDivisionId).toBeNull();
  });
  it("tiers move teams and send newcomers to the lowest division", () => {
    const p = planCompetition(sc, teams, ["t2-2026", "t1-2026"], "2026", "2027", { mode: "tiers", promote: 1, relegate: 1 }, new Set(["sc-prem-2027"]), "Premier");
    expect(p.teams.map((t) => `${t.name}:${t.outcome}:${t.toDivisionId}`)).toEqual(["A:relegated:d2", "B:promoted:d1"]);
    expect(p.entryDivisionId).toBe("d2"); expect(p.exists).toBe(true);
  });
  it("tiers with no ladder or one division leave teams in place with a warning", () => {
    expect(planCompetition(sc, teams, [], "2026", "2027", { mode: "tiers", promote: 1, relegate: 1 }, new Set(), "x").warnings[0]).toMatch(/no ladder/);
    expect(planCompetition({ ...sc, divisions: [{ divisionId: "d1" }] }, teams, ["t1-2026"], "2026", "2027", { mode: "tiers", promote: 1, relegate: 1 }, new Set(), "x").warnings[0]).toMatch(/two divisions/);
  });
  it("documents: draft competition with dates cleared; team with empty roster and history", () => {
    const p = planCompetition(sc, teams, ["t1-2026", "t2-2026"], "2026", "2027", DEFAULT_OPTION, new Set(), "Premier");
    const doc = nextSeasonCompetitionDoc(sc, p, "2026", "2027", "u", "now");
    expect(doc).toMatchObject({ seasonCompetitionId: "sc-prem-2027", season: "2027", status: "draft", displayName: "2027 Premier", blockoutPeriods: [], rolledOverFrom: "sc-prem-2026" });
    const t = nextSeasonTeamDoc(teams[0], p.teams[0], p, "2026", "2027", "now");
    expect(t).toMatchObject({ teamId: "t1-2027", canonicalTeamId: "t1", season: "2027", seasonCompetitionId: "sc-prem-2027", roster: [] });
    expect(t.promotionHistory[0]).toMatchObject({ season: "2027", outcome: "same" });
  });
});
