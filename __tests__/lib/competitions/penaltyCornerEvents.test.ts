// @vitest-environment node
import { describe, expect, it } from "vitest";
import { FixtureMatchEventSchema } from "@/lib/db/schemas/leagueFixture.schema";
import { validateMatchEventsAgainstRosters } from "@/lib/competitions/matchEventRoster";
import { computeMatchStats } from "@/lib/competitions/matchStats";
import { asMatchEvents } from "@/lib/competitions/playerSeasonStats";
import type { FixtureMatchEventPublic } from "@/types";

describe("penalty corner events", () => {
  it("accepts a team-level corner with an outcome and no player", () => {
    const r = FixtureMatchEventSchema.safeParse({
      kind: "penalty_corner",
      teamId: "H",
      outcome: "saved",
      minute: 12,
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.memberId).toBe("");
  });

  it("rejects a corner that names a player", () => {
    const r = FixtureMatchEventSchema.safeParse({ kind: "penalty_corner", teamId: "H", memberId: "M1" });
    expect(r.success).toBe(false);
  });

  it("still requires a player for every other kind", () => {
    expect(FixtureMatchEventSchema.safeParse({ kind: "goal", teamId: "H" }).success).toBe(false);
    expect(FixtureMatchEventSchema.safeParse({ kind: "goal", teamId: "H", memberId: "M1" }).success).toBe(true);
  });

  it("only allows an outcome on corners", () => {
    const r = FixtureMatchEventSchema.safeParse({ kind: "goal", teamId: "H", memberId: "M1", outcome: "goal" });
    expect(r.success).toBe(false);
  });

  it("rejects an unknown outcome", () => {
    const r = FixtureMatchEventSchema.safeParse({ kind: "penalty_corner", teamId: "H", outcome: "boom" });
    expect(r.success).toBe(false);
  });

  it("skips the roster check for a corner", () => {
    const roster = new Map<string, Set<string> | null>([["H", new Set(["M1"])], ["A", new Set(["M2"])]]);
    const r = validateMatchEventsAgainstRosters(
      [{ eventId: "e1", kind: "penalty_corner", teamId: "H", memberId: "", outcome: "goal" }],
      "H",
      "A",
      roster,
    );
    expect(r).toEqual({ ok: true });
  });

  it("counts corners per team in match stats", () => {
    const ev = (teamId: string, minute: number) =>
      ({ eventId: `${teamId}${minute}`, kind: "penalty_corner", teamId, memberId: "", minute }) as FixtureMatchEventPublic;
    const s = computeMatchStats([ev("H", 5), ev("H", 20), ev("A", 33)], "H", "A", {});
    const row = s.rows.find((x) => x.key === "pcs");
    expect(row).toMatchObject({ home: 2, away: 1 });
  });

  it("leaves corners out of player season totals", () => {
    const out = asMatchEvents([{ eventId: "e1", kind: "penalty_corner", teamId: "H", memberId: "" }]);
    expect(out).toHaveLength(0);
  });
});
