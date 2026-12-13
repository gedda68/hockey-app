import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/sharing/reach", async (orig) => ({ ...(await orig<object>()), sharedToPerson: async () => [] }));
import { currentLoans, loanForWindow, loanPeriodFilters } from "@/lib/pool/loans";
import { memberViewer, visiblePeriodsFilter } from "@/lib/nominations/periodScope";
import { squadStanding } from "@/lib/pool/rules";

const loan = { poolId: "p1", associationId: "rock", associationName: "Rockhampton", fromAssociationId: "bris", fromAssociationName: "Brisbane", ageGroup: "Under 16", tournamentId: "t1", tournamentName: "State U16s", seasonYear: "2026" };
const member = { memberId: "m1", repLoans: [loan, { ...loan, poolId: "old", seasonYear: "2025" }] };
const win = { scopeType: "association", scopeId: "rock", ageGroup: "Under 16", seasonYear: "2026" };

describe("loans seen from nominations", () => {
  it("only this season's loans count", () => {
    expect(currentLoans(member, "2026").map((l) => l.poolId)).toEqual(["p1"]);
    expect(currentLoans(null, "2026")).toEqual([]);
  });
  it("a loan matches the asking association's window for the same age group and season", () => {
    expect(loanForWindow(member, win)?.poolId).toBe("p1");
    expect(loanForWindow(member, { ...win, scopeId: "other" })).toBeNull();
    expect(loanForWindow(member, { ...win, ageGroup: "Under 18" })).toBeNull();
    expect(loanForWindow(member, { ...win, seasonYear: "2027" })).toBeNull();
    expect(loanForWindow(member, { ...win, scopeType: "club" })).toBeNull();
  });
  it("when the window is linked to a tournament, it must be the one the player was loaned for", () => {
    expect(loanForWindow(member, { ...win, linkedTournamentId: "t1" })?.poolId).toBe("p1");
    expect(loanForWindow(member, { ...win, linkedTournamentId: "t2" })).toBeNull();
  });
  it("builds a period filter for just the association and age group they were loaned for", () => {
    expect(loanPeriodFilters(currentLoans(member, "2026"))).toEqual([{ ownerId: "rock", ageGroup: "Under 16", season: "2026" }]);
  });
});

describe("a loaned player sees the asking association's nomination periods", () => {
  const year = String(new Date().getFullYear());
  const m = { memberId: "m1", membership: { clubId: "c1" }, repLoans: [{ ...loan, seasonYear: year }] };
  it("adds the loan to what their viewer can see", async () => {
    const v = memberViewer({ role: "player", userId: "u" } as never, m);
    expect(v.loanFilters).toEqual([{ ownerId: "rock", ageGroup: "Under 16", season: year }]);
    const db = { collection: () => ({ find: () => ({ toArray: async () => [] }) }) } as never;
    const f = await visiblePeriodsFilter(db, v) as { $or: unknown[] };
    expect(f.$or).toContainEqual({ ownerId: "rock", ageGroup: "Under 16", season: year });
  });
  it("a player with no loans gets no extra filters", () => {
    expect(memberViewer({ role: "player", userId: "u" } as never, { memberId: "m2", membership: { clubId: "c1" } }).loanFilters).toEqual([]);
  });
});

describe("reserve players count for the national pool", () => {
  it("a state reserve is treated like a shadow player", () => {
    const wins = [{ windowId: "ws", associationLevel: "state" }];
    expect(squadStanding("national", [{ windowId: "ws", status: "accepted", isReserve: true, ageGroup: "Under 16", season: "2026" }], wins, "Under 16", "2026")).toBe("shadow");
  });
});
