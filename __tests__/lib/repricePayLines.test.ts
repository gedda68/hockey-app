import { describe, expect, it, vi } from "vitest";

// What each official currently holds (rank 2 = level_2); anyone not listed holds nothing current.
const held: Record<string, string | null> = { u1: "level_2", u2: "level_2", u3: null };
vi.mock("@/lib/officiating/payTier", async (orig) => {
  const real = await orig<typeof import("@/lib/officiating/payTier")>();
  return { ...real, resolveTiers: vi.fn(async (_db: unknown, _a: string, people: { umpireId: string; slotTier?: string | null }[], _c: string[], defaultTier: string) => new Map(people.map((p) => {
    const cred = held[p.umpireId] ?? null;
    const rank = (t?: string | null) => (t === "level_2" ? 2 : 0);
    return [p.umpireId, real.chooseTier({ slotTier: p.slotTier, credentialTier: cred, defaultTier, slotRank: rank(p.slotTier), heldRank: rank(cred) })];
  }))) };
});
vi.mock("@/lib/officiating/resolveUmpireDisplay", () => ({ loadUmpireHomes: vi.fn(async () => new Map()), guestUmpireIds: vi.fn(() => new Set<string>()) }));

import { eligibleForReprice, repricePendingLines } from "@/lib/officiating/repricePayLines";

type Row = Record<string, unknown>;
const rates = [
  { qualificationTier: "community", matchLevel: "league", amountCents: 3000, currency: "AUD" },
  { qualificationTier: "level_2", matchLevel: "league", amountCents: 5000, currency: "AUD" },
];
const line = (o: Row): Row => ({ paymentLineId: "p1", fixtureId: "f1", umpireId: "u1", umpireType: "umpire", qualificationTier: "community", tierSource: "default", matchLevel: "league", amountCents: 3000, status: "pending", auto: true, ...o });

function db(lines: Row[]) {
  const updates: { id: unknown; set: Row }[] = [];
  return {
    updates,
    database: {
      collection: (n: string) => ({
        find: () => { const c = { limit: () => c, toArray: async () => lines }; return c; },
        findOne: async () => (n === "association_umpire_payment_schedules" ? { rates, defaultCurrency: "AUD" } : null),
        updateOne: async (q: Row, u: { $set: Row }) => { updates.push({ id: q.paymentLineId, set: u.$set }); },
      }),
    } as never,
  };
}

describe("re-pricing pending lines", () => {
  it("lifts a pending line to the level the official now holds", async () => {
    const d = db([line({})]);
    const r = await repricePendingLines(d.database, "bha", { apply: true, by: "admin" });
    expect(r.changes).toEqual([expect.objectContaining({ fromTier: "community", toTier: "level_2", fromCents: 3000, toCents: 5000 })]);
    expect(d.updates[0].set).toMatchObject({ qualificationTier: "level_2", amountCents: 5000, tierSource: "credential" });
  });
  it("only reports on a preview", async () => {
    const d = db([line({})]);
    const r = await repricePendingLines(d.database, "bha", { apply: false, by: "admin" });
    expect(r.changes).toHaveLength(1);
    expect(d.updates).toEqual([]);
  });
  it("leaves hand-edited, manual, unpriced and already-correct lines alone", async () => {
    expect(eligibleForReprice(line({ amountManual: true }))).toBe(false);
    expect(eligibleForReprice(line({ tierSource: "slot" }))).toBe(true);
    expect(eligibleForReprice(line({ auto: false }))).toBe(false);
    expect(eligibleForReprice(line({ status: "approved" }))).toBe(false);
    const d = db([line({ umpireId: "u2", qualificationTier: "level_2", amountCents: 5000 })]);
    const r = await repricePendingLines(d.database, "bha", { apply: true, by: "admin" });
    expect(r.changes).toEqual([]);
    expect(r.unchanged).toBe(1);
  });
  it("lowers a line to the default when the credential has lapsed", async () => {
    const d = db([line({ umpireId: "u3", qualificationTier: "level_2", tierSource: "credential", amountCents: 5000 })]);
    const r = await repricePendingLines(d.database, "bha", { apply: true, by: "admin" });
    expect(r.changes).toEqual([expect.objectContaining({ fromTier: "level_2", toTier: "community", fromCents: 5000, toCents: 3000 })]);
    expect(d.updates[0].set).toMatchObject({ qualificationTier: "community", tierSource: "default", amountCents: 3000 });
  });
  it("caps a tier set on the allocation at what the official holds", async () => {
    const d = db([line({ umpireId: "u3", qualificationTier: "level_2", tierSource: "slot", amountCents: 5000 })]);
    const r = await repricePendingLines(d.database, "bha", { apply: true, by: "admin" });
    expect(r.changes[0]).toMatchObject({ toTier: "community", toCents: 3000 });
    expect(d.updates[0].set).toMatchObject({ tierSource: "capped" });
  });
  it("keeps an allocation tier the official does hold", async () => {
    const d = db([line({ umpireId: "u1", qualificationTier: "level_2", tierSource: "slot", amountCents: 5000 })]);
    expect((await repricePendingLines(d.database, "bha", { apply: true, by: "admin" })).changes).toEqual([]);
  });
});
