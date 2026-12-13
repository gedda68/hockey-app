import { describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { applyCredits, issueCreditNote, openCreditCents, voidCreditNote } from "@/lib/finance/creditNotes";

type Doc = Record<string, unknown>;
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
function fakeDb(seed: Record<string, Doc[]>) {
  const data: Record<string, Doc[]> = clone(seed);
  const get = (d: Doc, k: string): unknown => k.split(".").reduce<unknown>((o, s) => (o as Doc | undefined)?.[s], d);
  const match = (d: Doc, f: Doc): boolean => Object.entries(f).every(([k, v]) => {
    if (v && typeof v === "object" && !Array.isArray(v)) { const o = v as Doc; if ("$gt" in o) return Number(get(d, k)) > Number(o.$gt); if ("$in" in o) return (o.$in as unknown[]).includes(get(d, k)); }
    return get(d, k) === v;
  });
  const col = (name: string) => {
    const rows = () => (data[name] ??= []);
    return {
      find: (f: Doc = {}) => { const out = rows().filter((d) => match(d, f)).map(clone); const api = { sort: () => api, limit: () => api, toArray: async () => out }; return api; },
      findOne: async (f: Doc) => { const d = rows().find((x) => match(x, f)); return d ? clone(d) : null; },
      countDocuments: async (f: Doc) => rows().filter((d) => match(d, f)).length,
      insertOne: async (d: Doc) => { rows().push(clone(d)); },
      updateOne: async (f: Doc, u: { $set?: Doc; $push?: Doc }) => { const d = rows().find((x) => match(x, f)); if (!d) return { matchedCount: 0, modifiedCount: 0 }; Object.assign(d, u.$set ?? {}); for (const [k, v] of Object.entries(u.$push ?? {})) ((d[k] ??= []) as unknown[]).push(v); return { matchedCount: 1, modifiedCount: 1 }; },
    };
  };
  return { db: { collection: col } as unknown as Db, data };
}
const seed = () => ({
  members: [{ memberId: "M1", clubId: "c1" }, { memberId: "M2", clubId: "c9" }],
  payments: [{ paymentId: "P1", memberId: "M1", clubId: "c1", amount: 100, status: "pending" }, { paymentId: "P2", memberId: "M1", clubId: "c1", amount: 30, status: "pending" }, { paymentId: "P0", memberId: "M1", clubId: "c1", amount: 50, status: "paid" }],
});
const club = { type: "club" as const, id: "c1" };

describe("credit notes", () => {
  it("needs a reason, a positive amount, a member in the club, and no more than the payment", async () => {
    const { db, data } = fakeDb(seed());
    expect(await issueCreditNote(db, { scope: club, memberId: "M1", amountCents: 500, reason: " ", by: "u" })).toMatchObject({ ok: false, status: 400 });
    expect(await issueCreditNote(db, { scope: club, memberId: "M1", amountCents: 0, reason: "x", by: "u" })).toMatchObject({ ok: false, status: 400 });
    expect(await issueCreditNote(db, { scope: club, memberId: "M2", amountCents: 500, reason: "x", by: "u" })).toMatchObject({ ok: false, status: 403 });
    expect(await issueCreditNote(db, { scope: club, memberId: "M1", amountCents: 6000, reason: "x", paymentId: "P0", by: "u" })).toMatchObject({ ok: false, status: 400 });
    expect(await issueCreditNote(db, { scope: club, memberId: "M1", amountCents: 5000, reason: "overcharged", paymentId: "P0", by: "u" })).toMatchObject({ ok: true });
    expect(data.credit_notes).toHaveLength(1);
    expect(await openCreditCents(db, club, "M1")).toBe(5000);
  });

  it("is taken off the next unpaid fees, oldest payment first, and the rest stays as credit", async () => {
    const { db, data } = fakeDb(seed());
    await issueCreditNote(db, { scope: club, memberId: "M1", amountCents: 12000, reason: "cancelled", by: "u" });
    const pending = clone((data.payments as Doc[]).filter((p) => p.status === "pending"));
    const total = await applyCredits(db, pending);
    expect(total).toBe(12000);
    const byId = Object.fromEntries((data.payments as Doc[]).map((p) => [p.paymentId, p]));
    expect(byId.P1).toMatchObject({ amount: 0, originalAmount: 100, creditAppliedCents: 10000 });
    expect(byId.P2).toMatchObject({ amount: 10, creditAppliedCents: 2000 });
    expect(byId.P0.amount).toBe(50); // a paid payment is never touched
    expect(await openCreditCents(db, club, "M1")).toBe(0);
    expect(data.credit_notes[0]).toMatchObject({ status: "used", remainingCents: 0 });
  });

  it("leaves unused credit open, and never uses another club's credit", async () => {
    const { db, data } = fakeDb(seed());
    await issueCreditNote(db, { scope: club, memberId: "M1", amountCents: 1000, reason: "r", by: "u" });
    const other = seed(); other.payments[0].clubId = "other";
    const o = fakeDb({ ...other, credit_notes: data.credit_notes });
    expect(await applyCredits(o.db, clone((o.data.payments as Doc[]).filter((p) => p.status === "pending")))).toBe(1000); // only P2 (c1) can use it
    expect(await applyCredits(db, [{ paymentId: "P1", memberId: "M1", clubId: "c1", amount: 100, status: "pending" }])).toBe(1000);
    expect(await openCreditCents(db, club, "M1")).toBe(0);
  });

  it("can be voided only while unused", async () => {
    const { db } = fakeDb(seed());
    const a = await issueCreditNote(db, { scope: club, memberId: "M1", amountCents: 1000, reason: "r", by: "u" });
    if (!a.ok) throw new Error("x");
    expect(await voidCreditNote(db, { scope: club, creditNoteId: a.creditNoteId, reason: "", by: "u" })).toMatchObject({ ok: false, status: 400 });
    expect(await voidCreditNote(db, { scope: { type: "club", id: "zzz" }, creditNoteId: a.creditNoteId, reason: "mistake", by: "u" })).toMatchObject({ ok: false, status: 409 });
    await applyCredits(db, [{ paymentId: "P2", memberId: "M1", clubId: "c1", amount: 5, status: "pending" }]);
    expect(await voidCreditNote(db, { scope: club, creditNoteId: a.creditNoteId, reason: "mistake", by: "u" })).toMatchObject({ ok: false, status: 409 });
  });
});
