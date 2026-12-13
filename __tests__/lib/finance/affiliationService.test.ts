import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";

const notices: { clubId: string; title: string }[] = [];
vi.mock("@/lib/finance/clubNotices", () => ({ notifyClub: async (_db: unknown, clubId: string, n: { title: string }) => { notices.push({ clubId, title: n.title }); } }));
import { generateAffiliationInvoices, sendAffiliationReminders, settleAffiliation } from "@/lib/finance/affiliationService";

type Doc = Record<string, unknown>;
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
function fakeDb(seed: Record<string, Doc[]>) {
  const data: Record<string, Doc[]> = clone(seed);
  const get = (d: Doc, k: string): unknown => k.split(".").reduce<unknown>((o, s) => (o as Doc | undefined)?.[s], d);
  const match = (d: Doc, f: Doc): boolean => Object.entries(f).every(([k, v]) => {
    if (k === "$or") return (v as Doc[]).some((x) => match(d, x));
    if (v && typeof v === "object" && !Array.isArray(v)) { const o = v as Doc; if ("$ne" in o) return get(d, k) !== o.$ne; if ("$in" in o) return (o.$in as unknown[]).includes(get(d, k)); }
    return get(d, k) === v;
  });
  const col = (name: string) => {
    const rows = () => (data[name] ??= []);
    return {
      find: (f: Doc = {}) => { const out = rows().filter((d) => match(d, f)).map(clone); const api = { sort: () => api, limit: () => api, toArray: async () => out }; return api; },
      findOne: async (f: Doc) => { const d = rows().find((x) => match(x, f)); return d ? clone(d) : null; },
      insertOne: async (d: Doc) => { rows().push(clone(d)); },
      updateOne: async (f: Doc, u: { $set?: Doc; $push?: Doc }) => { const d = rows().find((x) => match(x, f)); if (!d) return { matchedCount: 0, modifiedCount: 0 }; Object.assign(d, u.$set ?? {}); for (const [k, v] of Object.entries(u.$push ?? {})) ((d[k] ??= []) as unknown[]).push(v); return { matchedCount: 1, modifiedCount: 1 }; },
      updateMany: async (f: Doc, u: { $set: Doc }) => { for (const d of rows().filter((x) => match(x, f))) Object.assign(d, u.$set); },
    };
  };
  return { db: { collection: col } as unknown as Db, data };
}
const m = (id: string, club: string, dob: string, status = "active"): Doc => ({ memberId: id, clubId: club, status, personalInfo: { dateOfBirth: dob } });
const seed = () => ({
  associations: [{ associationId: "a1", affiliation: { enabled: true, juniorCents: 1000, seniorCents: 2000, mastersCents: 1500 } }],
  clubs: [{ id: "c1", name: "Club One", parentAssociationId: "a1" }, { id: "c2", name: "Club Two", parentAssociationId: "other" }],
  members: [m("1", "c1", "2015-01-01"), m("2", "c1", "1990-01-01"), m("3", "c1", "1950-01-01"), m("4", "c1", "1990-01-01", "inactive"), m("5", "c2", "1990-01-01"), m("6", "c1", "")],
});

beforeEach(() => { notices.length = 0; });

describe("affiliation invoices", () => {
  it("bills only the association's own clubs, per age group, counting active members and unknown ages as seniors", async () => {
    const { db, data } = fakeDb(seed());
    const r = await generateAffiliationInvoices(db, { associationId: "a1", year: 2027, by: "u" });
    expect(r).toMatchObject({ ok: true, created: [{ clubId: "c1", baseCents: 1000 + 2 * 2000 + 1500 }] });
    expect(data.association_invoices[0]).toMatchObject({ dueDate: "2027-06-30", counts: { junior: 1, senior: 2, masters: 1, unknownAge: 1 } });
    expect(data.finance_entries.map((e) => `${e.scopeType}:${e.direction}`).sort()).toEqual(["association:income", "club:expense"]);
    expect(notices).toHaveLength(1);
  });

  it("is safe to run twice and refuses when fees are off", async () => {
    const { db, data } = fakeDb(seed());
    await generateAffiliationInvoices(db, { associationId: "a1", year: 2027, by: "u" });
    const again = await generateAffiliationInvoices(db, { associationId: "a1", year: 2027, by: "u" });
    expect(again).toMatchObject({ ok: true, created: [], skipped: ["c1"] });
    expect(data.association_invoices).toHaveLength(1);
    const off = seed(); (off.associations[0].affiliation as Doc).enabled = false;
    expect(await generateAffiliationInvoices(fakeDb(off).db, { associationId: "a1", year: 2027, by: "u" })).toMatchObject({ ok: false, status: 409 });
  });

  it("settles with the late charge for the paid date, and books the money on that date", async () => {
    const { db, data } = fakeDb(seed());
    await generateAffiliationInvoices(db, { associationId: "a1", year: 2027, by: "u" });
    const id = String(data.association_invoices[0].invoiceId);
    const r = await settleAffiliation(db, { invoiceId: id, issuerAssociationId: "a1", action: "paid", by: "u", paidDate: "2027-07-03", now: new Date("2027-07-10T00:00:00Z") });
    expect(r).toEqual({ ok: true, amountCents: 6825, surchargePct: 5 });
    expect(data.finance_entries.every((e) => e.status === "active" && e.grossCents === 6825 && e.date === "2027-07-03")).toBe(true);
    expect(await settleAffiliation(db, { invoiceId: id, issuerAssociationId: "a1", action: "paid", by: "u" })).toMatchObject({ ok: false, status: 409 });
  });

  it("only the issuing association can settle, and a waiver needs a reason", async () => {
    const { db, data } = fakeDb(seed());
    await generateAffiliationInvoices(db, { associationId: "a1", year: 2027, by: "u" });
    const id = String(data.association_invoices[0].invoiceId);
    expect(await settleAffiliation(db, { invoiceId: id, issuerAssociationId: "zzz", action: "paid", by: "u" })).toMatchObject({ ok: false, status: 404 });
    expect(await settleAffiliation(db, { invoiceId: id, issuerAssociationId: "a1", action: "waived", by: "u" })).toMatchObject({ ok: false, status: 400 });
    expect(await settleAffiliation(db, { invoiceId: id, issuerAssociationId: "a1", action: "waived", by: "u", note: "hardship" })).toMatchObject({ ok: true });
    expect(data.finance_entries.every((e) => e.status === "voided")).toBe(true);
  });

  it("sends each reminder once, with the late charge once overdue, and none once paid", async () => {
    const { db, data } = fakeDb(seed());
    await generateAffiliationInvoices(db, { associationId: "a1", year: 2027, by: "u" });
    notices.length = 0;
    expect((await sendAffiliationReminders(db, new Date("2027-05-30T00:00:00Z"))).sent).toBe(0);
    expect((await sendAffiliationReminders(db, new Date("2027-05-31T00:00:00Z"))).sent).toBe(1);
    expect((await sendAffiliationReminders(db, new Date("2027-05-31T10:00:00Z"))).sent).toBe(0);
    expect((await sendAffiliationReminders(db, new Date("2027-06-23T00:00:00Z"))).sent).toBe(1);
    expect((await sendAffiliationReminders(db, new Date("2027-07-07T00:00:00Z"))).sent).toBe(1);
    expect(notices.map((n) => n.title)).toEqual(["Affiliation fee due in 30 days: $65.00", "Affiliation fee due in 7 days: $65.00", "Affiliation fee overdue: $68.25 now owing"]);
    expect(data.association_invoices[0].remindersSent).toBe(3);
  });
});
