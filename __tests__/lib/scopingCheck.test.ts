import { describe, expect, it } from "vitest";
import { findScopeProblems, leaks, subtree, guestTeamSummary } from "@/lib/access/scopingCheck";

const associations = [
  { associationId: "ha" }, { associationId: "hq", parentAssociationId: "ha" },
  { associationId: "bha", parentAssociationId: "hq" }, { associationId: "gha", parentAssociationId: "hq" },
];
const base = {
  associations,
  clubs: [{ id: "c-bne", name: "Brisbane Club", parentAssociationId: "bha" }, { id: "c-gc", name: "GC Club", parentAssociationId: "gha" }],
  teams: [{ teamId: "t-bne", clubId: "c-bne" }, { teamId: "t-gc", clubId: "c-gc" }],
  comps: [{ seasonCompetitionId: "sc-bne", owningAssociationId: "bha" }, { seasonCompetitionId: "sc-gc", owningAssociationId: "gha" }],
  fixtures: [{ fixtureId: "f1", seasonCompetitionId: "sc-bne", owningAssociationId: "bha", homeTeamId: "t-bne", awayTeamId: "t-bne" }],
  rosters: [{ id: "r1", associationId: "bha" }],
};

describe("findScopeProblems", () => {
  it("finds nothing when everything is filed under its own association", () => {
    expect(findScopeProblems(base)).toEqual([]);
  });
  it("flags a Gold Coast team playing in a Brisbane fixture", () => {
    const p = findScopeProblems({ ...base, fixtures: [{ ...base.fixtures[0], awayTeamId: "t-gc" }] });
    expect(p.map((x) => x.code)).toEqual(["fixture-foreign-team"]);
  });
  it("reports a visiting team as a notice, summarised once per team", () => {
    const f = base.fixtures[0];
    const p = findScopeProblems({ ...base, fixtures: [{ ...f, awayTeamId: "t-gc" }, { ...f, fixtureId: "f9", awayTeamId: "t-gc" }] });
    expect(p.every((x) => x.severity === "notice")).toBe(true);
    expect(guestTeamSummary(p)).toEqual([{ team: "t-gc", from: "gha", into: "bha", fixtures: 2 }]);
  });
  it("flags clubs and competitions with no or unknown owner, and unscoped rosters", () => {
    const p = findScopeProblems({
      ...base,
      clubs: [...base.clubs, { id: "c-x", name: "Nowhere" }, { id: "c-y", parentAssociationId: "zzz" }],
      comps: [...base.comps, { seasonCompetitionId: "sc-x" }],
      rosters: [{ id: "r2" }],
    }).map((x) => x.code).sort();
    expect(p).toEqual(["club-no-association", "club-unknown-association", "competition-no-owner", "roster-no-association"]);
  });
  it("flags a fixture whose owner differs from its competition's, and orphan fixtures", () => {
    const p = findScopeProblems({ ...base, fixtures: [{ fixtureId: "f2", seasonCompetitionId: "sc-bne", owningAssociationId: "gha" }, { fixtureId: "f3", seasonCompetitionId: "gone" }] }).map((x) => x.code);
    expect(p).toContain("fixture-owner-mismatch");
    expect(p).toContain("fixture-orphan");
  });
  it("flags an active club inside a deactivated association", () => {
    const p = findScopeProblems({ ...base, associations: associations.map((a) => (a.associationId === "gha" ? { ...a, active: false } : a)) });
    expect(p.map((x) => x.code)).toEqual(["active-club-in-inactive-association"]);
  });
  it("hq's competitions may use teams from clubs below it", () => {
    const p = findScopeProblems({ ...base, comps: [{ seasonCompetitionId: "sc-hq", owningAssociationId: "hq" }], fixtures: [{ fixtureId: "f9", seasonCompetitionId: "sc-hq", owningAssociationId: "hq", homeTeamId: "t-bne", awayTeamId: "t-gc" }] });
    expect(p).toEqual([]);
  });
});

describe("subtree and leaks", () => {
  it("subtree is the association and everything below it", () => {
    expect([...subtree("hq", associations)].sort()).toEqual(["bha", "gha", "hq"]);
    expect([...subtree("bha", associations)]).toEqual(["bha"]);
  });
  it("leaks lists ids outside the allowed set once each", () => {
    expect(leaks(["a", "b", "b", "c"], new Set(["a"]))).toEqual(["b", "c"]);
  });
});
