import { describe, expect, it } from "vitest";
import { suggestUmpires, type Official, type UmpMatch } from "@/lib/draw/umpires";

const T = Date.parse("2027-03-06T08:00:00+10:00");
const match = (id: string, i: number, over: Partial<UmpMatch> = {}): UmpMatch => ({ id, start: T + i * 3 * 3600_000, end: T + i * 3 * 3600_000 + 5400_000, venueId: "v1", homeTeamId: "h", awayTeamId: "a", slots: 1, ...over });
const home = (id: string): Official => ({ id, name: id, tier: 1 });
const guest = (id: string, from = "gha"): Official => ({ id, name: id, tier: 1, guest: true, homeAssociationId: from });
const opts = { clubOf: {} };

describe("guest umpires in draw suggestions", () => {
  it("fill-gaps (default): a guest is used only when nobody at home is free", () => {
    const r = suggestUmpires([match("m1", 0), match("m2", 0)], [home("H1"), guest("G1")], opts);
    const byMatch = Object.fromEntries(r.suggestions.map((s) => [s.matchId, s]));
    // both matches are at the same time, one home umpire: the second match gets the guest
    expect(Object.values(byMatch).map((s) => s.umpireId).sort()).toEqual(["G1", "H1"]);
    const g = r.suggestions.find((s) => s.umpireId === "G1")!;
    expect(g.guest).toBe(true);
    expect(g.homeAssociationId).toBe("gha");
    expect(g.notes.join(" ")).toMatch(/guest from gha/);
    expect(r.suggestions.find((s) => s.umpireId === "H1")!.guest).toBeUndefined();
  });
  it("home umpires are preferred even when a guest has done fewer matches", () => {
    const r = suggestUmpires([match("m1", 0)], [home("H1"), guest("G1")], { ...opts, priorLoad: { H1: 2 } });
    expect(r.suggestions[0].umpireId).toBe("H1");
  });
  it("never: guests are not suggested and the slot is reported as a gap", () => {
    const r = suggestUmpires([match("m1", 0)], [guest("G1")], { ...opts, guestPolicy: "never" });
    expect(r.suggestions).toHaveLength(0);
    expect(r.gaps).toHaveLength(1);
  });
  it("any: guests compete but still rank behind home umpires", () => {
    const r = suggestUmpires([match("m1", 0)], [guest("G1"), home("H1")], { ...opts, guestPolicy: "any" });
    expect(r.suggestions[0].umpireId).toBe("H1");
  });
  it("a guest is not double-booked or sent to a clashing match", () => {
    const r = suggestUmpires([match("m1", 0)], [guest("G1")], { ...opts, busy: { G1: [{ start: T, end: T + 5400_000, venueId: "v2" }] } });
    expect(r.suggestions).toHaveLength(0);
  });
  it("a guest from the playing club's own association rules still apply (own club)", () => {
    const g: Official = { ...guest("G1"), clubId: "clubA" };
    const r = suggestUmpires([match("m1", 0)], [g], { clubOf: { h: "clubA" } });
    expect(r.suggestions).toHaveLength(0);
  });
});
