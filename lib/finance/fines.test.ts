import { describe, it, expect, vi } from "vitest";
import { fineTotals, settleFine } from "./fines";
import { rowsFromManual } from "./books";

vi.mock("@/lib/email/client", () => ({ sendEmail: vi.fn() }));

type Doc = Record<string, unknown>;
function fakeDb(invoices: Doc[], entries: Doc[]) {
  const match = (d: Doc, q: Doc) => Object.entries(q).every(([k, v]) => (v && typeof v === "object" && "$in" in (v as Doc)) ? ((v as { $in: unknown[] }).$in).includes(d[k]) : d[k] === v);
  const col = (rows: Doc[]) => ({
    findOne: async (q: Doc) => rows.find((r) => match(r, q)) ?? null,
    updateOne: async (q: Doc, u: { $set?: Doc; $setOnInsert?: Doc }, o?: { upsert?: boolean }) => { const r = rows.find((x) => match(x, q)); if (r) { Object.assign(r, u.$set ?? {}); return { matchedCount: 1 }; } if (o?.upsert) rows.push({ ...q, ...(u.$setOnInsert ?? {}) }); return { matchedCount: 0 }; },
    updateMany: async (q: Doc, u: { $set: Doc }) => { for (const r of rows.filter((x) => match(x, q))) Object.assign(r, u.$set); return {}; },
    find: () => ({ project: () => ({ limit: () => ({ toArray: async () => [] }) }), limit: () => ({ toArray: async () => [] }) }),
  });
  const cols: Record<string, Doc[]> = { association_invoices: invoices, finance_entries: entries, association_notices: [] };
  return { collection: (n: string) => col(cols[n] ?? (cols[n] = [])) } as never;
}
const inv = (o: Doc = {}): Doc => ({ invoiceId: "i1", kind: "fine", issuerAssociationId: "hq", billedAssociationId: "gc", amountCents: 5000, description: "Late withdrawal", status: "issued", ...o });
const ent = (scopeId: string, direction: string): Doc => ({ entryId: `e-${scopeId}`, scopeId, direction, reference: "i1", status: "pending", date: "2026-01-01", grossCents: 5000, gst: "FRE", categoryId: "x", description: "d" });

describe("settleFine", () => {
  it("books the cash on both sides when paid", async () => {
    const entries = [ent("hq", "income"), ent("gc", "expense")];
    const r = await settleFine(fakeDb([inv()], entries), { invoiceId: "i1", issuerAssociationId: "hq", action: "paid", by: "u", paidDate: "2026-02-03", now: new Date("2026-03-01") });
    expect(r.ok).toBe(true);
    expect(entries.every((e) => e.status === "active" && e.date === "2026-02-03")).toBe(true);
  });
  it("voids the entries when waived, and needs a reason", async () => {
    const entries = [ent("hq", "income"), ent("gc", "expense")];
    const db = fakeDb([inv()], entries);
    expect(await settleFine(db, { invoiceId: "i1", issuerAssociationId: "hq", action: "waived", by: "u" })).toMatchObject({ ok: false, status: 400 });
    expect((await settleFine(db, { invoiceId: "i1", issuerAssociationId: "hq", action: "waived", by: "u", note: "Illness" })).ok).toBe(true);
    expect(entries.every((e) => e.status === "voided")).toBe(true);
  });
  it("only the issuer can settle, and only once", async () => {
    const db = fakeDb([inv()], [ent("hq", "income")]);
    expect(await settleFine(db, { invoiceId: "i1", issuerAssociationId: "gc", action: "paid", by: "u" })).toMatchObject({ ok: false, status: 404 });
    expect((await settleFine(db, { invoiceId: "i1", issuerAssociationId: "hq", action: "paid", by: "u" })).ok).toBe(true);
    expect(await settleFine(db, { invoiceId: "i1", issuerAssociationId: "hq", action: "waived", by: "u", note: "x" })).toMatchObject({ ok: false, status: 409 });
  });
  it("ignores a paid date in the future", async () => {
    const entries = [ent("hq", "income")];
    await settleFine(fakeDb([inv()], entries), { invoiceId: "i1", issuerAssociationId: "hq", action: "paid", by: "u", paidDate: "2099-01-01", now: new Date("2026-03-01T00:00:00Z") });
    expect(entries[0].date).toBe("2026-03-01");
  });
});

describe("fineTotals / books", () => {
  it("splits owed, owing, collected and waived", () => {
    const t = fineTotals([inv(), inv({ status: "paid", amountCents: 100 }), inv({ status: "waived", amountCents: 7 }), inv({ issuerAssociationId: "x", billedAssociationId: "hq", amountCents: 9 })], "hq");
    expect(t).toEqual({ owedToUsCents: 5000, weOweCents: 9, collectedCents: 100, paidByUsCents: 0, waivedCents: 7 });
  });
  it("leaves unpaid fines out of the books", () => {
    expect(rowsFromManual([ent("hq", "income"), { ...ent("hq", "income"), entryId: "b", status: "active" }] as never)).toHaveLength(1);
  });
});
