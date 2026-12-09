import { describe, expect, it } from "vitest";
import { suggestUmpires, type Official, type UmpMatch } from "@/lib/draw/umpires";

const T = Date.parse("2027-03-06T08:00:00+10:00");
const HOUR = 3600_000;
const m = (id: string, hoursAfter: number, competitionId: string, over: Partial<UmpMatch> = {}): UmpMatch => ({ id, start: T + hoursAfter * HOUR, end: T + hoursAfter * HOUR + 3000_000, venueId: "v1", homeTeamId: `h${id}`, awayTeamId: `a${id}`, slots: 1, competitionId, ...over });
const ump = (id: string): Official => ({ id, name: id, tier: 1 });
const base = { clubOf: {}, offset: "+10:00", tournamentCompetitions: new Set(["carnival", "carnival2"]), minGapMinutes: 120 };

describe("tournament exclusivity in the draw", () => {
  it("keeps an official who is on a tournament match off a league match that day", () => {
    const r = suggestUmpires([m("league", 6, "league")], [ump("U1")], { ...base, busy: { U1: [{ start: T, end: T + 3000_000, venueId: "v1", competitionId: "carnival" }] } });
    expect(r.suggestions).toEqual([]);
    expect(r.gaps[0].reason).toMatch(/tournament/);
  });
  it("keeps a league official off a tournament match that day", () => {
    const r = suggestUmpires([m("t", 6, "carnival")], [ump("U1")], { ...base, busy: { U1: [{ start: T, end: T + 3000_000, venueId: "v1", competitionId: "league" }] } });
    expect(r.suggestions).toEqual([]);
  });
  it("does not let one official work two different tournaments in a day", () => {
    const r = suggestUmpires([m("t2", 6, "carnival2")], [ump("U1")], { ...base, busy: { U1: [{ start: T, end: T + 3000_000, venueId: "v1", competitionId: "carnival" }] } });
    expect(r.suggestions).toEqual([]);
  });
  it("allows back-to-back matches inside the same tournament, ignoring the usual gap", () => {
    const r = suggestUmpires([m("t2", 1, "carnival")], [ump("U1")], { ...base, busy: { U1: [{ start: T, end: T + 3000_000, venueId: "v1", competitionId: "carnival" }] } });
    expect(r.suggestions.map((s) => s.umpireId)).toEqual(["U1"]);
  });
  it("still enforces the gap between league matches", () => {
    const r = suggestUmpires([m("l2", 1, "league")], [ump("U1")], { ...base, busy: { U1: [{ start: T, end: T + 3000_000, venueId: "v1", competitionId: "league" }] } });
    expect(r.suggestions).toEqual([]);
  });
  it("is fine on a different day", () => {
    const r = suggestUmpires([m("league", 30, "league")], [ump("U1")], { ...base, busy: { U1: [{ start: T, end: T + 3000_000, venueId: "v1", competitionId: "carnival" }] } });
    expect(r.suggestions.map((s) => s.umpireId)).toEqual(["U1"]);
  });
  it("does not mix an official across tournament and league matches within one plan", () => {
    const r = suggestUmpires([m("t", 0, "carnival"), m("l", 6, "league")], [ump("U1")], base);
    expect(r.suggestions.map((s) => s.matchId)).toEqual(["t"]);
    expect(r.gaps.map((g) => g.matchId)).toEqual(["l"]);
  });
  it("can be switched off by the association", () => {
    const r = suggestUmpires([m("league", 6, "league")], [ump("U1")], { ...base, tournamentExclusive: false, busy: { U1: [{ start: T, end: T + 3000_000, venueId: "v1", competitionId: "carnival" }] } });
    expect(r.suggestions).toHaveLength(1);
  });
  it("prefers someone already in the tournament that day", () => {
    const r = suggestUmpires([m("t2", 1, "carnival")], [ump("A"), ump("B")], { ...base, busy: { B: [{ start: T, end: T + 3000_000, venueId: "v1", competitionId: "carnival" }] } });
    expect(r.suggestions[0].umpireId).toBe("B");
  });
});
