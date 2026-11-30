import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeDb } from "../../helpers/fakeDb";

let current: ReturnType<typeof fakeDb>;
let allowed = true;
let scopeOk = true;

vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => current.db, default: Promise.resolve({ db: () => current.db }) }));
vi.mock("@/lib/access/enforce", () => ({ areaGuard: async () => null }));
vi.mock("@/lib/audit/auditedRoute", () => ({ auditedRoute: (h: unknown) => h }));
vi.mock("@/lib/auth/middleware", () => ({
  requireAnyPermission: async () => (allowed ? { user: { userId: "u-treasurer" } } : { user: {}, response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) }),
  requireResourceAccess: async () => (scopeOk ? { user: {} } : { response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) }),
}));

import { GET as getReport } from "@/app/api/admin/finance/[scopeType]/[scopeId]/report/route";
import { GET as getBudget, PUT as putBudget } from "@/app/api/admin/finance/[scopeType]/[scopeId]/budget/route";
import { DELETE as delEntry, GET as getEntries, POST as postEntry } from "@/app/api/admin/finance/[scopeType]/[scopeId]/entries/route";

const p = (type: string, id: string) => ({ params: Promise.resolve({ scopeType: type, scopeId: id }) });
const req = (path: string, method = "GET", body?: unknown) => new NextRequest(`http://x/api/admin/finance/club/c1/${path}`, { method, body: body ? JSON.stringify(body) : undefined });
const entry = { direction: "income", date: "2026-03-10", amount: 110, gst: "GST", categoryId: "inc-sponsorship", description: "Acme sponsorship" };

beforeEach(() => {
  allowed = true; scopeOk = true;
  current = fakeDb({
    payments: [{ paymentId: "p1", status: "paid", paidDate: new Date("2026-02-01T00:00:00Z"), clubId: "c1", lineItems: [{ type: "club", name: "Fee", amount: 220, gstIncluded: true }] }, { paymentId: "p2", status: "paid", paidDate: new Date("2026-02-01T00:00:00Z"), clubId: "other", lineItems: [{ type: "club", amount: 999 }] }],
    expense_ledger: [{ entryId: "e1", scopeType: "club", scopeId: "c1", status: "paid", date: "2026-03-01", amountCents: 3300, gstIncluded: true, categoryName: "Umpire" }],
    finance_entries: [], finance_budgets: [],
  });
});

describe("finance API", () => {
  it("adds a manual entry and counts it in the report with the payments and ledger", async () => {
    const r = await postEntry(req("entries", "POST", entry), p("club", "c1"));
    expect(r.status).toBe(201);
    expect(current.data.finance_entries[0]).toMatchObject({ scopeType: "club", scopeId: "c1", grossCents: 11000, gst: "GST", createdBy: "u-treasurer" });
    const j = await (await getReport(req("report?year=2026"), p("club", "c1"))).json();
    expect(j.count).toBe(3);
    expect(j.report.totals).toMatchObject({ incomeCents: 20000 + 10000, expenseCents: 3000, resultCents: 27000 });
    expect(j.report.gst).toEqual({ collectedCents: 2000 + 1000, paidCents: 300, payableCents: 2700 });
    expect(j.bas[2].quarter).toBe(3);
  });
  it("rejects a bad entry", async () => {
    expect((await postEntry(req("entries", "POST", { ...entry, amount: -5 }), p("club", "c1"))).status).toBe(400);
    expect(current.data.finance_entries).toHaveLength(0);
  });
  it("voids a manual entry so it leaves the report, and only within its own organisation", async () => {
    await postEntry(req("entries", "POST", entry), p("club", "c1"));
    const id = current.data.finance_entries[0].entryId as string;
    expect((await delEntry(req(`entries?entryId=${id}`, "DELETE"), p("club", "other-club"))).status).toBe(404);
    expect((await delEntry(req(`entries?entryId=${id}`, "DELETE"), p("club", "c1"))).status).toBe(200);
    expect(current.data.finance_entries[0].status).toBe("voided");
    expect((await (await getReport(req("report?year=2026"), p("club", "c1"))).json()).count).toBe(2);
  });
  it("saves a budget, cleaned, and shows it against actuals", async () => {
    const res = await putBudget(req("budget", "PUT", { year: 2026, lines: [{ categoryId: "inc-registration", amountCents: 25000 }, { categoryId: "bogus", amountCents: 5 }] }), p("club", "c1"));
    expect((await res.json()).lines).toEqual([{ categoryId: "inc-registration", amountCents: 25000 }]);
    expect((await (await getBudget(req("budget?year=2026"), p("club", "c1"))).json()).lines).toHaveLength(1);
    const j = await (await getReport(req("report?year=2026"), p("club", "c1"))).json();
    expect(j.report.income[0]).toMatchObject({ categoryId: "inc-registration", actualCents: 20000, budgetCents: 25000, varianceCents: -5000 });
    expect((await putBudget(req("budget", "PUT", { year: "x", lines: [] }), p("club", "c1"))).status).toBe(400);
  });
  it("exports a Xero statement", async () => {
    const res = await getReport(req("report?year=2026&format=xero"), p("club", "c1"));
    expect(res.headers.get("content-type")).toContain("text/csv");
    const csv = await res.text();
    expect(csv.split("\n")[0]).toBe("*Date,*Amount,Payee,Description,Reference");
    expect(csv).toContain("01/02/2026,220.00");
    expect(csv).toContain("01/03/2026,-33.00");
  });
  it("lists transactions newest first", async () => {
    const j = await (await getEntries(req("entries?year=2026"), p("club", "c1"))).json();
    expect(j.rows.map((r: { id: string }) => r.id)).toEqual(["led-e1", "pay-p1-0"]);
  });
  it("refuses people without permission or access, and unknown scope types", async () => {
    allowed = false; expect((await getReport(req("report"), p("club", "c1"))).status).toBe(403);
    allowed = true; scopeOk = false; expect((await getReport(req("report"), p("club", "c1"))).status).toBe(403);
    scopeOk = true; expect((await getReport(req("report"), p("team", "t1"))).status).toBe(404);
  });
});
