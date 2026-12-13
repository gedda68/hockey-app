import { describe, expect, it } from "vitest";
import { findPlayerClashes, type ClashFixture } from "@/lib/draw/playerClashes";

const at = (iso: string) => Date.parse(iso);
const fx = (id: string, start: string, home: string, away: string, mins = 90): ClashFixture => ({ id, start: at(start), end: at(start) + mins * 60_000, homeTeamId: home, awayTeamId: away });
const roster = { A: ["p1", "p2"], B: ["p1", "p3"], C: ["p4"], D: ["p5"], E: ["p2"] };

describe("players down for two teams", () => {
  it("blocks overlapping matches", () => {
    const r = findPlayerClashes([fx("f1", "2026-03-14T08:00:00+10:00", "A", "C"), fx("f2", "2026-03-14T08:30:00+10:00", "B", "D")], { rosterByTeam: roster });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ memberId: "p1", severity: "block", kind: "overlap", teamIds: ["A", "B"] });
  });

  it("warns for the same day when matches do not overlap", () => {
    const r = findPlayerClashes([fx("f1", "2026-03-14T08:00:00+10:00", "A", "C"), fx("f2", "2026-03-14T14:00:00+10:00", "B", "D")], { rosterByTeam: roster });
    expect(r[0]).toMatchObject({ memberId: "p1", severity: "warn", kind: "same_day" });
  });

  it("ignores different days, and the same team playing twice", () => {
    expect(findPlayerClashes([fx("f1", "2026-03-14T08:00:00+10:00", "A", "C"), fx("f2", "2026-03-15T08:00:00+10:00", "B", "D")], { rosterByTeam: roster })).toHaveLength(0);
    expect(findPlayerClashes([fx("f1", "2026-03-14T08:00:00+10:00", "A", "C"), fx("f2", "2026-03-14T14:00:00+10:00", "A", "D")], { rosterByTeam: roster })).toHaveLength(0);
  });

  it("uses a recorded squad instead of the whole roster", () => {
    const fixtures = [fx("f1", "2026-03-14T08:00:00+10:00", "A", "C"), fx("f2", "2026-03-14T08:30:00+10:00", "B", "D")];
    expect(findPlayerClashes(fixtures, { rosterByTeam: roster, squadByFixture: { f2: { B: ["p3"] } } })).toHaveLength(0);
  });

  it("uses local days, so a late match and an early one next morning are different days", () => {
    const r = findPlayerClashes([fx("f1", "2026-03-14T22:30:00+10:00", "A", "C"), fx("f2", "2026-03-15T07:00:00+10:00", "B", "D")], { rosterByTeam: roster });
    expect(r).toHaveLength(0);
  });

  it("lists blocks before warnings and reports each player once per pair of matches", () => {
    const fixtures = [fx("f1", "2026-03-14T08:00:00+10:00", "A", "C"), fx("f2", "2026-03-14T08:30:00+10:00", "B", "D"), fx("f3", "2026-03-14T16:00:00+10:00", "E", "D")];
    const r = findPlayerClashes(fixtures, { rosterByTeam: roster });
    expect(r.map((x) => `${x.memberId}:${x.severity}`)).toEqual(["p1:block", "p2:warn"]);
  });
});
