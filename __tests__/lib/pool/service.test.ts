import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/exemptions/notify", () => ({ notifyMember: vi.fn(async () => undefined) }));
vi.mock("@/lib/finance/fines", () => ({ notifyAssociation: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth/resourceAccessDb", () => ({ userCanAccessAssociationResource: vi.fn(async () => false) }));
vi.mock("@/lib/auth/sessionMember", () => ({ resolveSessionMemberId: vi.fn(async () => null) }));
vi.mock("@/lib/access/guardians", () => ({ guardianIdsFor: vi.fn(async () => []), isMinor: () => false }));

import { associationFor, completePoolOnPayment, createOffer, createPoolFeePayment } from "@/lib/pool/service";
import { notifyAssociation } from "@/lib/finance/fines";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
function fakeDb(data: Record<string, Doc[]>) {
  const match = (d: Doc, q: Doc): boolean => Object.entries(q).every(([k, v]) => {
    if (k === "$or") return (v as Doc[]).some((x) => match(d, x));
    const val = k.split(".").reduce((o: any, p) => (Array.isArray(o) ? o.map((x) => x?.[p]) : o?.[p]), d); // eslint-disable-line @typescript-eslint/no-explicit-any
    if (v && typeof v === "object" && "$nin" in v) return !(v.$nin as unknown[]).includes(val);
    if (v && typeof v === "object" && "$ne" in v) return !(Array.isArray(val) ? val.includes(v.$ne) : val === v.$ne);
    if (v && typeof v === "object" && "$in" in v) return (v.$in as unknown[]).includes(val);
    return val === v;
  });
  const col = (name: string) => ({
    findOne: async (q: Doc) => (data[name] ?? []).find((d) => match(d, q)) ?? null,
    find: (q: Doc) => ({ limit: () => ({ toArray: async () => (data[name] ?? []).filter((d) => match(d, q)) }), toArray: async () => (data[name] ?? []).filter((d) => match(d, q)) }),
    insertOne: async (d: Doc) => { (data[name] ??= []).push(d); },
    updateOne: async (q: Doc, u: Doc) => { const d = (data[name] ?? []).find((x) => match(x, q)); if (!d) return { modifiedCount: 0 }; Object.assign(d, u.$set ?? {}); for (const [k, v] of Object.entries(u.$push ?? {})) (d[k] ??= []).push(v); return { modifiedCount: 1 }; },
  });
  return { collection: col } as never;
}
const base = (): Record<string, Doc[]> => ({
  associations: [{ associationId: "qld", name: "Queensland", level: 1, hierarchy: ["aus"] }, { associationId: "bris", name: "Brisbane", level: 2, hierarchy: ["aus", "qld"], parentAssociationId: "qld" }],
  clubs: [{ id: "c1", name: "Alpha HC", parentAssociationId: "bris" }],
  members: [{ memberId: "m1", clubId: "c1", personalInfo: { firstName: "Sam", lastName: "Jones", dateOfBirth: "2011-04-01", gender: "gender-female" } }],
  rep_nominations: [], nomination_windows: [], association_player_pool: [], payments: [],
});
const by = { userId: "u1", via: "player" as const, autoApprove: false };

describe("which association a player belongs to", () => {
  it("is the club's own association for the city pool and the state body for state and national", async () => {
    const db = fakeDb(base());
    expect(await associationFor(db, "c1", "city")).toMatchObject({ associationId: "bris", level: 2 });
    expect(await associationFor(db, "c1", "state")).toMatchObject({ associationId: "qld", level: 1 });
    expect(await associationFor(db, "c1", "national")).toMatchObject({ associationId: "qld", level: 1 });
  });
});

describe("offering a player", () => {
  it("waits for approval when the player or club offers, and tells the association", async () => {
    const data = base();
    const r = await createOffer(fakeDb(data), { memberId: "m1", ageGroup: "Under 16", tier: "city", seasonYear: "2026", by });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.offer).toMatchObject({ status: "pending_approval", associationId: "bris", clubName: "Alpha HC", firstName: "Sam", lastInitial: "J" });
    expect(notifyAssociation).toHaveBeenCalled();
  });
  it("goes straight in when the association offers", async () => {
    const r = await createOffer(fakeDb(base()), { memberId: "m1", ageGroup: "Under 16", tier: "city", seasonYear: "2026", by: { ...by, via: "association", autoApprove: true } });
    expect(r.ok && r.offer.status).toBe("in_pool");
  });
  it("refuses the wrong age, a duplicate, a squad member, and the national pool without a state reserve spot", async () => {
    const data = base();
    const db = fakeDb(data);
    expect(await createOffer(db, { memberId: "m1", ageGroup: "Under 14", tier: "city", seasonYear: "2026", by })).toMatchObject({ ok: false, status: 400 });
    expect(await createOffer(db, { memberId: "m1", ageGroup: "Under 16", tier: "national", seasonYear: "2026", by })).toMatchObject({ ok: false, status: 409 });
    expect((await createOffer(db, { memberId: "m1", ageGroup: "Under 16", tier: "city", seasonYear: "2026", by })).ok).toBe(true);
    expect(await createOffer(db, { memberId: "m1", ageGroup: "Under 16", tier: "city", seasonYear: "2026", by })).toMatchObject({ ok: false, status: 409 });
    data.nomination_windows.push({ windowId: "w1", category: "rep-team", seasonYear: "2026", associationLevel: "state", ageGroup: "Under 16" });
    data.rep_nominations.push({ memberId: "m1", windowId: "w1", status: "accepted", isShadow: true, ageGroup: "Under 16", season: "2026" });
    expect((await createOffer(db, { memberId: "m1", ageGroup: "Under 16", tier: "national", seasonYear: "2026", by })).ok).toBe(true);
    data.rep_nominations.push({ memberId: "m1", windowId: "w2", status: "accepted", ageGroup: "Under 16", season: "2026" });
    data.nomination_windows.push({ windowId: "w2", category: "rep-team", seasonYear: "2026", associationLevel: "city", ageGroup: "Under 16" });
    data.association_player_pool.length = 0;
    expect(await createOffer(db, { memberId: "m1", ageGroup: "Under 16", tier: "city", seasonYear: "2026", by })).toMatchObject({ ok: false, status: 409 });
  });
});

describe("pools by gender", () => {
  it("records the player's gender, and refuses a record without male or female", async () => {
    const data = base();
    const r = await createOffer(fakeDb(data), { memberId: "m1", ageGroup: "Under 16", tier: "city", seasonYear: "2026", by });
    expect(r.ok && r.offer.gender).toBe("female");
    data.members[0].personalInfo.gender = "Prefer not to say";
    data.association_player_pool.length = 0;
    expect(await createOffer(fakeDb(data), { memberId: "m1", ageGroup: "Under 16", tier: "city", seasonYear: "2026", by })).toMatchObject({ ok: false, status: 400 });
  });
});

describe("release fee payment", () => {
  it("is a pending payment to the releasing association, and paying it grants the permission once", async () => {
    const data = base();
    const db = fakeDb(data);
    data.members[0].repLoans = [];
    const offer = { poolId: "pool-1", memberId: "m1", memberName: "Sam Jones", ageGroup: "Under 16", tier: "city", seasonYear: "2026", associationId: "bris", associationLevel: 2, status: "awaiting_payment", request: { associationId: "rock", associationName: "Rockhampton", tournamentId: "t1", tournamentName: "State U16s", tournamentStart: "2026-06-20", requestedBy: "u2", requestedAt: "" }, steps: [] } as never;
    const paymentId = await createPoolFeePayment(db, offer, 2500);
    expect(data.payments[0]).toMatchObject({ kind: "pool-release-fee", amountCents: 2500, status: "pending", owningAssociationId: "bris" });
    data.association_player_pool.push({ ...(offer as object), feePaymentId: paymentId } as Doc);
    expect(await completePoolOnPayment(db, [paymentId])).toBe(1);
    expect(data.association_player_pool[0].status).toBe("loaned");
    expect(data.members[0].repLoans).toHaveLength(1);
    expect(await completePoolOnPayment(db, [paymentId])).toBe(0);
    expect(data.members[0].repLoans).toHaveLength(1);
  });
});
