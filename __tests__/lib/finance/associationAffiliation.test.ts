import { beforeEach, describe, expect, it, vi } from "vitest";

const notices: unknown[] = [];
vi.mock("@/lib/finance/fines", async (orig) => ({ ...(await orig<object>()), notifyAssociation: vi.fn(async (_db: unknown, id: string, n: unknown) => { notices.push({ id, n }); }) }));
vi.mock("@/lib/finance/clubNotices", () => ({ notifyClub: vi.fn() }));

import { generateAssociationAffiliationInvoices } from "@/lib/finance/affiliationService";

type Doc = Record<string, unknown>;
function match(d: Doc, f: Doc): boolean {
  return Object.entries(f).every(([k, v]) => {
    const x = d[k];
    if (v && typeof v === "object" && "$in" in v) return ((v as { $in: unknown[] }).$in).some((y) => y === x || (Array.isArray(x) && x.includes(y)));
    return x === v;
  });
}
function fakeDb(data: Record<string, Doc[]>) {
  return {
    collection(name: string) {
      data[name] ??= [];
      const rows = data[name];
      return {
        find: (f: Doc = {}) => ({ limit: () => ({ toArray: async () => rows.filter((r) => match(r, f)) }), toArray: async () => rows.filter((r) => match(r, f)) }),
        findOne: async (f: Doc) => rows.find((r) => match(r, f)) ?? null,
        insertOne: async (d: Doc) => { rows.push(d); },
      };
    },
  } as never;
}

const fees = { enabled: true, juniorCents: 1000, seniorCents: 2000, mastersCents: 1500 };
const reg = (memberId: string, clubId: string, roleIds: string[]) => ({ memberId, clubId, roleIds, status: "active", seasonYear: 2026 });
let data: Record<string, Doc[]>;
beforeEach(() => {
  notices.length = 0;
  data = {
    associations: [
      { associationId: "nat", name: "National", affiliation: fees },
      { associationId: "qld", name: "Queensland", parentAssociationId: "nat" },
      { associationId: "nsw", name: "New South Wales", parentAssociationId: "nat" },
      { associationId: "qld-north", name: "North Qld", parentAssociationId: "qld" },
    ],
    clubs: [{ id: "c1", parentAssociationId: "qld" }, { id: "c2", parentAssociationId: "qld-north" }, { id: "c3", parentAssociationId: "nsw" }],
    members: [
      { memberId: "p1", personalInfo: { dateOfBirth: "2012-01-01" } }, { memberId: "p2", personalInfo: { dateOfBirth: "1990-01-01" } },
      { memberId: "p3", personalInfo: { dateOfBirth: "1950-01-01" } }, { memberId: "v1", personalInfo: { dateOfBirth: "1980-01-01" } },
    ],
    registrations: [
      reg("p1", "c1", ["role-player"]), reg("p2", "c2", ["role-player"]), reg("p3", "c2", ["role-player"]),
      reg("v1", "c1", ["role-volunteer"]), reg("p2", "c1", ["role-player"]), reg("p2", "c3", ["role-player"]),
    ],
  };
});

describe("generateAssociationAffiliationInvoices", () => {
  it("bills each association below on registered players across all its clubs, counted once", async () => {
    const r = await generateAssociationAffiliationInvoices(fakeDb(data), { associationId: "nat", year: 2026, by: "u1", now: new Date("2026-12-14T00:00:00Z") });
    expect(r).toMatchObject({ ok: true });
    const inv = data.association_invoices;
    const qld = inv.find((i) => i.billedAssociationId === "qld")!;
    expect(qld.counts).toMatchObject({ junior: 1, senior: 1, masters: 1 });
    expect(qld.baseCents).toBe(1000 + 2000 + 1500);
    expect(qld).toMatchObject({ kind: "affiliation", issuerAssociationId: "nat", dueDate: "2026-06-30", status: "issued" });
    const nsw = inv.find((i) => i.billedAssociationId === "nsw")!;
    expect(nsw.counts).toMatchObject({ junior: 0, senior: 1, masters: 0 });
    expect(inv.some((i) => i.billedAssociationId === "qld-north")).toBe(false); // not a direct child
  });
  it("charges the association rates and a flat fee for coaches, umpires and other roles, once a person", async () => {
    data.associations[0].affiliation = { ...fees, associationFees: { juniorCents: 500, seniorCents: 700, mastersCents: 600 }, roleFees: { coachCents: 3000, umpireCents: 1000 } };
    data.registrations.push(reg("k1", "c1", ["role-coach"]), reg("k2", "c2", ["role-coach"]), reg("k2", "c1", ["role-coach"]), reg("u1", "c1", ["role-umpire"]), reg("v2", "c1", ["role-volunteer"]), reg("p2", "c1", ["role-coach"]));
    await generateAssociationAffiliationInvoices(fakeDb(data), { associationId: "nat", year: 2026, by: "u1" });
    const qld = data.association_invoices.find((i) => i.billedAssociationId === "qld")!;
    // 1 junior $5 + 1 senior $7 + 1 masters $6, 2 coaches $30 each, 1 umpire $10; p2 also plays so their coaching is not charged
    expect(qld.baseCents).toBe(500 + 700 + 600 + 6000 + 1000);
    expect(qld.roleCounts).toMatchObject({ coach: 2, umpire: 1 });
    expect(String(qld.description)).toContain("coaches 2, umpires 1");
  });
  it("books both sides and tells the billed association", async () => {
    await generateAssociationAffiliationInvoices(fakeDb(data), { associationId: "nat", year: 2026, by: "u1" });
    const e = data.finance_entries.filter((x) => x.reference === data.association_invoices.find((i) => i.billedAssociationId === "nsw")!.invoiceId);
    expect(e.map((x) => [x.scopeId, x.direction])).toEqual([["nat", "income"], ["nsw", "expense"]]);
    expect(notices.map((n) => (n as { id: string }).id).sort()).toEqual(["nsw", "qld"]);
  });
  it("is safe to run twice", async () => {
    const db = fakeDb(data);
    await generateAssociationAffiliationInvoices(db, { associationId: "nat", year: 2026, by: "u1" });
    const again = await generateAssociationAffiliationInvoices(db, { associationId: "nat", year: 2026, by: "u1" });
    expect(again).toMatchObject({ ok: true, created: [], skipped: ["qld", "nsw"] });
    expect(data.association_invoices).toHaveLength(2);
  });
  it("refuses until fees are switched on", async () => {
    data.associations[0].affiliation = { ...fees, enabled: false };
    expect(await generateAssociationAffiliationInvoices(fakeDb(data), { associationId: "nat", year: 2026, by: "u1" })).toMatchObject({ ok: false, status: 409 });
  });
});
