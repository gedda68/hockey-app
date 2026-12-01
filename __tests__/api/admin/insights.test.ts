import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { fakeDb } from "../../helpers/fakeDb";

let current: ReturnType<typeof fakeDb>;
let perms = { finance: true, reports: true };
let area: string | null = null; // an area the matrix refuses
let resourceDenied = false;

vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => current.db, default: Promise.resolve({ db: () => current.db }) }));
vi.mock("@/lib/dbName", () => ({ dbName: () => "hockey-app" }));
vi.mock("@/lib/access/enforce", () => ({ areaGuard: async (a: string) => (a === area ? NextResponse.json({ error: "no" }, { status: 403 }) : null) }));
vi.mock("@/lib/audit/auditedRoute", () => ({ auditedRoute: (h: unknown) => h }));
vi.mock("@/lib/rateLimit", () => ({ rateLimitResponse: () => null }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => ({ userId: "u-1", role: "club-admin" }) }));
vi.mock("@/lib/auth/middleware", () => ({
  requireResourceAccess: async () => (resourceDenied ? { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) } : { user: {} }),
  requireAnyPermission: async (_r: unknown, list: string[]) => {
    const isFinance = list.includes("club.fees");
    return (isFinance ? perms.finance : perms.reports) ? { user: { userId: "u-1" } } : { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  },
}));

import { GET as report } from "@/app/api/admin/insights/[scopeType]/[scopeId]/report/[kind]/route";
import { GET as pack } from "@/app/api/admin/insights/[scopeType]/[scopeId]/pack/route";
import { GET as listArchive, POST as saveArchive } from "@/app/api/admin/insights/[scopeType]/[scopeId]/archive/route";
import { GET as openArchive } from "@/app/api/admin/insights/[scopeType]/[scopeId]/archive/[snapshotId]/route";
import { GET as cron } from "@/app/api/cron/archive-reports/route";

const req = (path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) => new NextRequest(`http://x/api/${path}`, { method, body: body ? JSON.stringify(body) : undefined, headers });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctx = (scopeType = "club", scopeId = "c1", extra: Record<string, string> = {}): any => ({ params: Promise.resolve({ scopeType, scopeId, ...extra }) });

beforeEach(() => {
  perms = { finance: true, reports: true }; area = null; resourceDenied = false;
  current = fakeDb({
    associations: [{ associationId: "a1", name: "Queensland Hockey" }],
    clubs: [{ id: "c1", name: "Northside HC", parentAssociationId: "a1" }, { id: "c2", name: "Southside HC", parentAssociationId: "a1" }],
    members: [{ memberId: "m1", personalInfo: { gender: "Female", dateOfBirth: "2014-01-01" } }, { memberId: "m2", personalInfo: { gender: "Male", dateOfBirth: "1990-01-01" } }, { memberId: "m3", personalInfo: { gender: "Female", dateOfBirth: "2015-01-01" } }],
    "club-registrations": [
      { memberId: "m1", seasonYear: "2026", clubId: "c1", status: "active", roleIds: ["player"] }, { memberId: "m2", seasonYear: "2026", clubId: "c1", status: "active", roleIds: ["coach"] },
      { memberId: "m1", seasonYear: "2025", clubId: "c1", status: "active", roleIds: ["player"] }, { memberId: "m3", seasonYear: "2026", clubId: "c2", status: "active", roleIds: ["player"] },
    ],
    "association-registrations": [],
    teamRosters: [{ clubId: "c1", season: "2026", teams: [{ name: "Men A", players: new Array(12).fill({}) }, { name: "Men B", players: new Array(6).fill({}) }] }],
    member_credentials: [{ memberId: "m2", kind: "coach", status: "verified", expiresOn: null }],
    payments: [{ clubId: "c1", amount: 100, status: "paid", createdAt: "2026-02-01T00:00:00Z" }, { clubId: "c1", amount: 50, status: "pending", createdAt: "2026-02-01T00:00:00Z" }],
    shop_orders: [{ orderId: "o1", scopeType: "club", scopeId: "c1", status: "paid", totalCents: 8000, gstCents: 727, createdAt: "2026-03-10T02:00:00Z", paidMethod: "stripe", buyer: { isMember: true }, lines: [{ productId: "p1", productName: "Hoodie", variantId: "L", qty: 1, grossCents: 8000, tierLabel: "Member" }] }],
    shop_tickets: [], shop_products: [{ productId: "p1", scopeType: "club", scopeId: "c1", name: "Hoodie", kind: "merch", variants: [{ variantId: "L", label: "L" }] }], shop_stock: [{ productId: "p1", variantId: "L", limit: 5, remaining: 4, sold: 1 }],
    payments_unused: [], expense_ledger: [], finance_entries: [{ entryId: "e1", scopeType: "club", scopeId: "c1", status: "active", direction: "expense", date: "2026-03-01", categoryId: "exp-venue", description: "Pitch", grossCents: 20000, gstCents: 0 }], finance_budgets: [], report_snapshots: [],
  });
});

const url = (kind: string, qs = "year=2026&season=2026") => `x/report/${kind}?${qs}`;

describe("live reports", () => {
  it("sales: reads the shop for this organisation only", async () => {
    const j = await (await report(req(url("sales")), ctx("club", "c1", { kind: "sales" }))).json();
    expect(j.organisation).toBe("Northside HC");
    expect(j.data.totals).toMatchObject({ orders: 1, grossCents: 8000 });
    expect(j.data.stock[0]).toMatchObject({ variant: "L", remaining: 4 });
    const other = await (await report(req(url("sales")), ctx("club", "c2", { kind: "sales" }))).json();
    expect(other.data.totals.orders).toBe(0);
  });
  it("money: income by purpose, costs and cost per player", async () => {
    const j = await (await report(req(url("money")), ctx("club", "c1", { kind: "money" }))).json();
    expect(j.data.expenseCents).toBe(20000);
    expect(j.data.perPlayer).toMatchObject({ players: 1, teams: 2, costCents: 20000, costPerTeamCents: 10000 });
  });
  it("counts: history by season with the gender and age split", async () => {
    const j = await (await report(req(url("counts")), ctx("club", "c1", { kind: "counts" }))).json();
    expect(j.data.seasons.map((s: { season: string; members: { total: number } }) => [s.season, s.members.total])).toEqual([["2025", 1], ["2026", 2]]);
    expect(j.data.seasons[1].players.byGenderAge["Under 14"]).toMatchObject({ Female: 1 });
  });
  it("league: ranks the clubs under an association and flags gaps", async () => {
    const j = await (await report(req(url("league")), ctx("association", "a1", { kind: "league" }))).json();
    const north = j.data.rows.find((r: { name: string }) => r.name === "Northside HC");
    expect(north).toMatchObject({ members: 2, players: 1, teams: 2, teamsUnderMinimum: 1, coaches: 1, coachesAccredited: 1, billedCents: 15000, collectedCents: 10000 });
    expect(north.flags).toEqual(expect.arrayContaining(["short-squads", "no-umpire", "no-first-aid", "fees-overdue"]));
    expect(j.data.rows).toHaveLength(2);
    expect(j.data.summary.clubs).toBe(2);
  });
  it("the club league is for associations only", async () => {
    expect((await report(req(url("league")), ctx("club", "c1", { kind: "league" }))).status).toBe(403);
  });
  it("refuses unknown reports and unknown organisation types", async () => {
    expect((await report(req(url("nope")), ctx("club", "c1", { kind: "nope" }))).status).toBe(404);
    expect((await report(req(url("sales")), ctx("team", "c1", { kind: "sales" }))).status).toBe(404);
  });
  it("treasurers see money and sales but not counts; others the reverse", async () => {
    perms = { finance: true, reports: false };
    expect((await report(req(url("money")), ctx("club", "c1", { kind: "money" }))).status).toBe(200);
    expect((await report(req(url("counts")), ctx("club", "c1", { kind: "counts" }))).status).toBe(403);
    perms = { finance: false, reports: true };
    expect((await report(req(url("counts")), ctx("club", "c1", { kind: "counts" }))).status).toBe(200);
    expect((await report(req(url("sales")), ctx("club", "c1", { kind: "sales" }))).status).toBe(403);
    perms = { finance: false, reports: false };
    expect((await report(req(url("counts")), ctx("club", "c1", { kind: "counts" }))).status).toBe(403);
  });
  it("respects the matrix area and the organisation scope", async () => {
    area = "fees";
    expect((await report(req(url("money")), ctx("club", "c1", { kind: "money" }))).status).toBe(403);
    expect((await report(req(url("counts")), ctx("club", "c1", { kind: "counts" }))).status).toBe(200);
    resourceDenied = true;
    expect((await report(req(url("counts")), ctx("club", "c1", { kind: "counts" }))).status).toBe(403);
  });
  it("downloads csv and xlsx", async () => {
    const csv = await report(req(url("counts", "year=2026&season=2026&format=csv")), ctx("club", "c1", { kind: "counts" }));
    expect(csv.headers.get("content-type")).toContain("text/csv");
    expect(await csv.text()).toContain("Season,Group,Age group,Female,Male,Other,Unknown,Total");
    const x = await report(req(url("sales", "year=2026&format=xlsx")), ctx("club", "c1", { kind: "sales" }));
    expect(x.headers.get("content-disposition")).toMatch(/Northside-HC-sales-2026\.xlsx/);
    expect(XLSX.read(Buffer.from(await x.arrayBuffer()), { type: "buffer" }).SheetNames).toContain("Sales by product");
  });
});

describe("board pack", () => {
  it("puts every report the person may see in one workbook", async () => {
    const res = await pack(req("x/pack?year=2026&season=2026"), ctx("club", "c1"));
    const names = XLSX.read(Buffer.from(await res.arrayBuffer()), { type: "buffer" }).SheetNames;
    expect(names).toEqual(expect.arrayContaining(["Contents", "Sales summary", "Money by purpose", "Member and player counts"]));
    expect(names).not.toContain("Club league");
    const assoc = XLSX.read(Buffer.from(await (await pack(req("x/pack?year=2026&season=2026"), ctx("association", "a1"))).arrayBuffer()), { type: "buffer" }).SheetNames;
    expect(assoc).toContain("Club league");
  });
  it("leaves out what the person may not see, and refuses when nothing is left", async () => {
    perms = { finance: false, reports: true };
    const names = XLSX.read(Buffer.from(await (await pack(req("x/pack?year=2026"), ctx("club", "c1"))).arrayBuffer()), { type: "buffer" }).SheetNames;
    expect(names).not.toContain("Money by purpose");
    perms = { finance: false, reports: false };
    expect((await pack(req("x/pack"), ctx("club", "c1"))).status).toBe(403);
  });
});

describe("archive", () => {
  it("saves today's figures and reopens them exactly as they were", async () => {
    const res = await saveArchive(req("x/archive", "POST", { label: "AGM 2026", year: 2026, season: "2026" }), ctx("club", "c1"));
    expect(res.status).toBe(201);
    const { saved, packId } = await res.json();
    expect(saved.map((s: { kind: string }) => s.kind).sort()).toEqual(["counts", "money", "sales"]);
    expect(packId).toMatch(/^pack-/);
    // the books change afterwards; the archive does not
    current.data.shop_orders![0]!.totalCents = 99999;
    const sales = saved.find((s: { kind: string }) => s.kind === "sales");
    const snap = await (await openArchive(req("x"), ctx("club", "c1", { snapshotId: sales.snapshotId }))).json();
    expect(snap.snapshot).toMatchObject({ title: "Sales and events: AGM 2026", organisation: "Northside HC", createdBy: "u-1" });
    expect(snap.snapshot.data.totals.grossCents).toBe(8000);
    const csv = await openArchive(req("x?format=csv"), ctx("club", "c1", { snapshotId: sales.snapshotId }));
    expect(await csv.text()).toContain("Paid orders,1");
    const xl = await openArchive(req("x?format=xlsx"), ctx("club", "c1", { snapshotId: sales.snapshotId }));
    expect(XLSX.read(Buffer.from(await xl.arrayBuffer()), { type: "buffer" }).SheetNames).toContain("Sales summary");
  });
  it("lists saved reports newest first, without the figures, and only those the person may open", async () => {
    await saveArchive(req("x/archive", "POST", { year: 2026 }), ctx("club", "c1"));
    await saveArchive(req("x/archive", "POST", { year: 2026 }), ctx("club", "c2"));
    const all = (await (await listArchive(req("x/archive"), ctx("club", "c1"))).json()).snapshots;
    expect(all).toHaveLength(3);
    expect(all[0].data).toBeUndefined();
    expect((await (await listArchive(req("x/archive?kind=money"), ctx("club", "c1"))).json()).snapshots).toHaveLength(1);
    perms = { finance: false, reports: true };
    expect((await (await listArchive(req("x/archive"), ctx("club", "c1"))).json()).snapshots.map((s: { kind: string }) => s.kind)).toEqual(["counts"]);
  });
  it("refuses to save a report the person may not see, and to open another organisation's", async () => {
    perms = { finance: false, reports: true };
    expect((await saveArchive(req("x/archive", "POST", { kinds: ["money"] }), ctx("club", "c1"))).status).toBe(403);
    perms = { finance: true, reports: true };
    const { saved } = await (await saveArchive(req("x/archive", "POST", { kinds: ["counts"] }), ctx("club", "c1"))).json();
    expect((await openArchive(req("x"), ctx("club", "c2", { snapshotId: saved[0].snapshotId }))).status).toBe(404);
    expect((await saveArchive(req("x/archive", "POST", { kinds: ["bogus"] }), ctx("club", "c1"))).status).toBe(400);
  });
});

describe("monthly archive", () => {
  const call = (secret?: string) => cron(req("cron/archive-reports", "GET", undefined, secret ? { authorization: `Bearer ${secret}` } : {}));
  it("needs the cron secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect((await call()).status).toBe(401);
    expect((await call("wrong")).status).toBe(401);
    vi.unstubAllEnvs();
    expect((await call("x")).status).toBe(503);
  });
  it("saves each organisation once a month and skips those already saved", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    const first = await (await call("s3cret")).json();
    expect(first).toMatchObject({ failed: 0, organisationsProcessed: 3 });
    expect(first.saved).toBe(3 * 3 + 1); // two clubs and an association: counts, money, sales; plus the league
    const again = await (await call("s3cret")).json();
    expect(again).toMatchObject({ saved: 0, organisationsProcessed: 0 });
    expect(current.data.report_snapshots!.every((s) => s.auto === true && s.createdBy === "system")).toBe(true);
    vi.unstubAllEnvs();
  });
});
