import { describe, it, expect } from "vitest";
import { loadOfficialsScope, UMPIRE_ROLE } from "./officialsScope";

const fakeDb = (cols: Record<string, Record<string, unknown>[]>) => ({
  collection: (n: string) => ({
    findOne: async (q: Record<string, unknown>) => (cols[n] ?? []).find((d) => Object.entries(q).every(([k, v]) => d[k] === v)) ?? null,
  }),
}) as never;

describe("loadOfficialsScope", () => {
  it("returns null when nothing matches", async () => {
    expect(await loadOfficialsScope(fakeDb({}), "nope")).toBeNull();
  });
  it("adapts a rep tournament to a competition-shaped scope", async () => {
    const db = fakeDb({ rep_tournaments: [{ tournamentId: "t1", title: "State Titles", hostId: "hq", startDate: "2026-07-01", endDate: "2026-07-03" }] });
    const s = await loadOfficialsScope(db, "t1");
    expect(s?.kind).toBe("rep");
    expect(s?.doc.seasonCompetitionId).toBe("t1");
    expect(s?.tournament).toBe(true);
  });
  it("exposes an umpire role for tournaments", () => {
    expect(UMPIRE_ROLE.key).toBe("umpire");
  });
});
