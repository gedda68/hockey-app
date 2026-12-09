import { describe, it, expect } from "vitest";
import { validRequirements, competitionPositions, matchPositions, participatingAssociations, technicalPool } from "@/lib/officiating/technicalPositions";

const roles = [{ key: "timing-judge", label: "Timing Judge" }, { key: "tournament-director", label: "Tournament Director" }] as never;

describe("validRequirements", () => {
  it("accepts a good list", () => {
    const r = validRequirements([{ roleKey: "tournament-director", scope: "competition", count: 1 }, { roleKey: "timing-judge", scope: "match", count: 1 }], roles);
    expect(r.ok).toBe(true);
  });
  it("rejects unknown roles, bad scope, bad count and duplicates", () => {
    expect(validRequirements([{ roleKey: "nope", scope: "match", count: 1 }], roles).ok).toBe(false);
    expect(validRequirements([{ roleKey: "timing-judge", scope: "x", count: 1 }], roles).ok).toBe(false);
    expect(validRequirements([{ roleKey: "timing-judge", scope: "match", count: 0 }], roles).ok).toBe(false);
    expect(validRequirements([{ roleKey: "timing-judge", scope: "match", count: 1 }, { roleKey: "timing-judge", scope: "match", count: 1 }], roles).ok).toBe(false);
    expect(validRequirements("x", roles).ok).toBe(false);
  });
});

describe("competitionPositions", () => {
  it("ignores declined appointments", () => {
    const p = competitionPositions([{ roleKey: "tournament-director", scope: "competition", count: 2 }], [
      { appointmentId: "1", roleKey: "tournament-director", memberId: "a", status: "accepted" },
      { appointmentId: "2", roleKey: "tournament-director", memberId: "b", status: "declined" },
    ]);
    expect(p).toEqual([{ roleKey: "tournament-director", required: 2, filled: 1, open: 1 }]);
  });
});

describe("matchPositions", () => {
  const reqs = [{ roleKey: "timing-judge", scope: "match" as const, count: 1 }];
  it("returns only matches still short and skips finished ones", () => {
    const out = matchPositions(reqs, [
      { fixtureId: "f1", umpires: [{ roleKey: "timing-judge", allocationStatus: "allocated" }] },
      { fixtureId: "f2", umpires: [{ roleKey: "timing-judge", allocationStatus: "declined" }] },
      { fixtureId: "f3" },
      { fixtureId: "f4", status: "completed" },
    ]);
    expect(out.map((o) => o.fixtureId)).toEqual(["f2", "f3"]);
  });
});

function fakeDb(data: Record<string, Record<string, unknown>[]>) {
  return {
    collection: (n: string) => ({
      find: () => { const rows = data[n] ?? []; const c = { project: () => c, limit: () => c, sort: () => c, toArray: async () => rows }; return c; },
    }),
  } as never;
}

describe("participatingAssociations / technicalPool", () => {
  it("includes host, explicit and team associations", async () => {
    const db = fakeDb({ league_fixtures: [{ homeTeamId: "t1", awayTeamId: "t2" }], teams: [{ teamId: "t1", associationId: "gha" }, { teamId: "t2", associationId: "bha" }] });
    const ids = await participatingAssociations(db, { seasonCompetitionId: "s", owningAssociationId: "qld", participatingAssociationIds: ["nsw"] });
    expect(ids.sort()).toEqual(["bha", "gha", "nsw", "qld"]);
  });
  it("pools people from several registers", async () => {
    const db = fakeDb({ technical_official_register: [{ memberId: "m1", displayName: "A", associationId: "gha", roleKeys: ["timing-judge"] }, { memberId: "m2", displayName: "B", associationId: "bha", roleKeys: ["timing-judge"] }] });
    const pool = await technicalPool(db, ["gha", "bha"], "timing-judge");
    expect(pool.map((p) => p.memberId).sort()).toEqual(["m1", "m2"]);
  });
});
