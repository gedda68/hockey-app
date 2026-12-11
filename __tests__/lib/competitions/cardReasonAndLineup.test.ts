// @vitest-environment node
import { describe, expect, it } from "vitest";
import { FixtureMatchEventSchema } from "@/lib/db/schemas/leagueFixture.schema";
import { isCard, withoutPrivateFields } from "@/lib/competitions/eventKinds";
import { playedMemberIds, playedOptions, playersToCheck } from "@/lib/competitions/matchLineup";

const ok = (v: unknown) => FixtureMatchEventSchema.safeParse(v).success;

describe("card reasons", () => {
  it("accepts a reason on any card and trims it", () => {
    for (const kind of ["green_card", "yellow_card", "red_card"]) {
      expect(ok({ kind, teamId: "H", memberId: "M1", reason: "Dangerous tackle" })).toBe(true);
    }
    const r = FixtureMatchEventSchema.safeParse({ kind: "red_card", teamId: "H", memberId: "M1", reason: "  Abuse  " });
    expect(r.success && r.data.reason).toBe("Abuse");
  });
  it("still accepts older cards that have no reason", () => {
    expect(ok({ kind: "yellow_card", teamId: "H", memberId: "M1" })).toBe(true);
  });
  it("refuses a reason on anything that is not a card, or one that is far too long", () => {
    expect(ok({ kind: "goal", teamId: "H", memberId: "M1", reason: "x" })).toBe(false);
    expect(ok({ kind: "red_card", teamId: "H", memberId: "M1", reason: "x".repeat(201) })).toBe(false);
  });
  it("knows what a card is", () => {
    expect(isCard("red_card")).toBe(true);
    expect(isCard("goal")).toBe(false);
  });
  it("removes the reason before events go to public pages, and leaves the rest alone", () => {
    const out = withoutPrivateFields([{ kind: "red_card", memberId: "M1", reason: "Abuse", minute: 12 }, { kind: "goal", memberId: "M2" }]);
    expect(out[0]).toEqual({ kind: "red_card", memberId: "M1", minute: 12 });
    expect("reason" in out[0]).toBe(false);
    expect(out[1]).toEqual({ kind: "goal", memberId: "M2" });
  });
});

describe("who played", () => {
  const players = [
    { memberId: "GK", shirtNumber: 1, isGoalkeeper: true, started: true },
    { memberId: "P2", shirtNumber: 7, started: true },
    { memberId: "SUB", shirtNumber: 14, started: false },
    { memberId: "DNP", shirtNumber: 20, didNotPlay: true },
  ];
  it("leaves out people marked as not playing", () => {
    expect([...playedMemberIds(players)].sort()).toEqual(["GK", "P2", "SUB"]);
  });
  it("offers the players with this match's shirt numbers and marks goalkeepers", () => {
    const names = new Map([["GK", { displayName: "Gina Keeper", jerseyNumber: 99 }], ["P2", { displayName: "Pat Two", jerseyNumber: 2 }]]);
    const opts = playedOptions(players, names)!;
    expect(opts.map((o) => o.memberId)).toEqual(["GK", "P2", "SUB"]);
    expect(opts[0]).toMatchObject({ displayName: "Gina Keeper", jerseyNumber: 1, isGoalkeeper: true });
    expect(opts[2].displayName).toBe("SUB"); // no name known: falls back to the id rather than hiding them
  });
  it("returns null when no line-up has been recorded, so the roster is used", () => {
    expect(playedOptions(null, new Map())).toBeNull();
    expect(playedOptions([], new Map())).toBeNull();
  });
  it("checks both the scorer and the assist", () => {
    expect(playersToCheck({ kind: "goal", memberId: "A", assistMemberId: "B" })).toEqual(["A", "B"]);
    expect(playersToCheck({ kind: "long_corner", memberId: "" })).toEqual([]);
  });
});
