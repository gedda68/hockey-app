import { describe, expect, it } from "vitest";
import { buildPools, poolName } from "@/lib/pool/overview";
import type { PoolOffer } from "@/lib/pool/rules";

const o = (id: string, extra: Partial<PoolOffer> = {}): PoolOffer => ({ poolId: id, memberId: `m-${id}`, memberName: `Sam ${id}`, firstName: "Sam", lastInitial: id.toUpperCase(), clubName: "Alpha HC", gender: "male", ageGroup: "Under 16", tier: "state", seasonYear: "2026", associationId: "qld", associationName: "Queensland", associationLevel: 1, offeredBy: "u", offeredVia: "player", status: "in_pool", steps: [], createdAt: "", updatedAt: "", ...extra });
const req = { associationId: "nsw", associationName: "NSW", tournamentName: "State Titles", tournamentStart: "2026-06-20", requestedBy: "u", requestedAt: "" };
const teams = new Map([["m-a", { teamName: "U16 Boys A", position: "Goalkeeper" }]]);

describe("pool names", () => {
  it("juniors are boys and girls; opens and masters are men and women", () => {
    expect(poolName("Under 16", "male", "state")).toBe("Under 16 Boys · State");
    expect(poolName("Under 18", "female", "city")).toBe("Under 18 Girls · City / regional");
    expect(poolName("Masters 35", "female", "city")).toBe("Masters 35 Women · City / regional");
    expect(poolName("Opens", "male", "national")).toBe("Opens Men · National");
  });
});

describe("pool lists", () => {
  it("keeps men and women, age groups and levels as separate lists", () => {
    const pools = buildPools([o("a"), o("b", { gender: "female" }), o("c", { ageGroup: "Under 18" }), o("d", { tier: "city" })], new Map(), "qld");
    expect(pools.map((p) => p.title).sort()).toEqual(["Under 16 Boys · City / regional", "Under 16 Boys · State", "Under 16 Girls · State", "Under 18 Boys · State"]);
    for (const p of pools) expect(p.rows).toHaveLength(1);
  });
  it("shows name, club, team and position, marks who is available, and who is loaned where", () => {
    const [p] = buildPools([o("a"), o("b", { status: "loaned", request: req }), o("c", { status: "requested", request: req })], teams, "qld");
    const a = p.rows.find((r) => r.poolId === "a")!, b = p.rows.find((r) => r.poolId === "b")!, c = p.rows.find((r) => r.poolId === "c")!;
    expect(a).toMatchObject({ available: true, clubName: "Alpha HC", teamName: "U16 Boys A", position: "Goalkeeper" });
    expect(b).toMatchObject({ available: false, loanedTo: { associationName: "NSW", tournamentName: "State Titles", confirmed: true } });
    expect(c.loanedTo?.confirmed).toBe(false);
    expect(p.availableCount).toBe(1);
    expect(p.rows[0].poolId).toBe("a"); // available players first
  });
  it("other associations see first name and last initial until the player is accepted; the own association sees all", () => {
    const rows = (acting: string) => buildPools([o("a"), o("b", { status: "awaiting_consent", request: req })], new Map(), acting)[0].rows;
    expect(rows("nsw").find((r) => r.poolId === "a")).toMatchObject({ name: "Sam A.", nameHidden: true });
    expect(rows("nsw").find((r) => r.poolId === "b")).toMatchObject({ name: "Sam b", nameHidden: false });
    expect(rows("qld").find((r) => r.poolId === "a")).toMatchObject({ name: "Sam a", own: true });
  });
  it("leaves out offers not yet approved, ended ones and players without a gender", () => {
    const pools = buildPools([o("a", { status: "pending_approval" }), o("b", { status: "recalled" }), o("c", { status: "cancelled" }), o("d", { status: "withdrawn" }), o("e", { gender: undefined })], new Map(), "qld");
    expect(pools).toEqual([]);
  });
});
