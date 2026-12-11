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
vi.mock("@/lib/tenant/requestTenant", () => ({ getPublicTenantFromRequest: async () => ({ kind: "club", id: "c1" }) }));
vi.mock("@/lib/rateLimit", () => ({ rateLimitResponse: () => null }));
let sessionRole = "club-admin";
let seniorPerm = false;
vi.mock("@/lib/auth/session", () => ({ getSession: async () => ({ userId: "u-1", role: sessionRole }) }));
vi.mock("@/lib/auth/middleware", () => ({
  requireResourceAccess: async () => (resourceDenied ? { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) } : { user: {} }),
  requireAnyPermission: async (_r: unknown, list: string[]) => {
    if (list.includes("reports.financial") && !list.includes("club.fees")) return seniorPerm ? { user: { userId: "u-1" } } : { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    const isFinance = list.includes("club.fees");
    return (isFinance ? perms.finance : perms.reports) ? { user: { userId: "u-1" } } : { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  },
}));

import { GET as report } from "@/app/api/admin/insights/[scopeType]/[scopeId]/report/[kind]/route";
import { GET as getFigures, PUT as putFigures } from "@/app/api/admin/insights/[scopeType]/[scopeId]/public-figures/route";
import { GET as publicGet } from "@/app/api/public/figures/route";
import { GET as listShares, POST as makeShare, DELETE as revokeShare } from "@/app/api/admin/insights/[scopeType]/[scopeId]/share/route";
import { GET as openShared } from "@/app/api/public/report-share/[token]/route";
import { GET as accessList } from "@/app/api/admin/insights/[scopeType]/[scopeId]/access/route";
import { GET as pack } from "@/app/api/admin/insights/[scopeType]/[scopeId]/pack/route";
import { GET as listArchive, POST as saveArchive } from "@/app/api/admin/insights/[scopeType]/[scopeId]/archive/route";
import { GET as openArchive } from "@/app/api/admin/insights/[scopeType]/[scopeId]/archive/[snapshotId]/route";
import { GET as getLeaving, PUT as putLeaving } from "@/app/api/admin/insights/[scopeType]/[scopeId]/leaving/route";
import { PUT as putTargets, DELETE as clearTargets } from "@/app/api/admin/insights/[scopeType]/[scopeId]/targets/route";
import { GET as cron } from "@/app/api/cron/archive-reports/route";

const req = (path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) => new NextRequest(`http://x/api/${path}`, { method, body: body ? JSON.stringify(body) : undefined, headers });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctx = (scopeType = "club", scopeId = "c1", extra: Record<string, string> = {}): any => ({ params: Promise.resolve({ scopeType, scopeId, ...extra }) });

beforeEach(() => {
  perms = { finance: true, reports: true }; area = null; resourceDenied = false; sessionRole = "club-admin"; seniorPerm = false;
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

describe("forward-looking reports", () => {
  const get = async (kind: string, scope = "c1", type = "club", qs = "year=2026&season=2026") => (await report(req(url(kind, qs)), ctx(type, scope, { kind }))).json();
  it("targets: first season is the starting point, then it can be locked", async () => {
    const j = await get("targets");
    expect(j.data.baselineLocked).toBe(false);
    expect(j.data.lines.find((l: { group: string }) => l.group === "total")).toMatchObject({ actual: 1, baseline: 1 });
    const res = await putTargets(req("x/targets", "PUT", { season: "2025" }), ctx("club", "c1"));
    expect(res.status).toBe(200);
    const after = await get("targets");
    expect(after.data.baselineLocked).toBe(true);
    expect(after.data.baselineSeason).toBe("2025");
    expect(after.data.years).toBe(1);
    expect(after.data.lines.find((l: { group: string }) => l.group === "total")).toMatchObject({ target: 2, status: "below" }); // 1 player +3% rounds up to 2
    expect((await clearTargets(req("x/targets", "DELETE"), ctx("club", "c1"))).status).toBe(200);
    expect((await get("targets")).data.baselineLocked).toBe(false);
  });
  it("targets: refuses a bad or empty season, and people without report access", async () => {
    expect((await putTargets(req("x/targets", "PUT", { season: "abc" }), ctx("club", "c1"))).status).toBe(400);
    expect((await putTargets(req("x/targets", "PUT", { season: "2010" }), ctx("club", "c1"))).status).toBe(400);
    perms = { finance: true, reports: false };
    expect((await putTargets(req("x/targets", "PUT", { season: "2025" }), ctx("club", "c1"))).status).toBe(403);
  });
  it("forecast: projects players forward by age group", async () => {
    const j = await get("forecast");
    expect(j.data.current.total).toBe(1);
    expect(j.data.seasons).toHaveLength(3);
  });
  it("cash: 13 weeks, with a balance only when one is given", async () => {
    const j = await get("cash");
    expect(j.data.weeks).toHaveLength(13);
    expect(j.data.weeks[0].balanceCents).toBeNull();
    const k = await get("cash", "c1", "club", "year=2026&opening=1000");
    expect(k.data.assumptions.openingCents).toBe(100000);
    expect(k.data.weeks[12].balanceCents).not.toBeNull();
  });
  it("cash needs finance access", async () => {
    perms = { finance: false, reports: true };
    expect((await report(req(url("cash")), ctx("club", "c1", { kind: "cash" }))).status).toBe(403);
  });
  it("squads: lists the short team first", async () => {
    const j = await get("squads");
    expect(j.data.rows.map((r: { team: string; status: string }) => [r.team, r.status])).toEqual([["Men B", "short"], ["Men A", "tight"]]);
    expect(j.data.summary.playersNeeded).toBe(5);
  });
  it("officials: counts accredited coaches", async () => {
    const j = await get("officials");
    expect(j.data.counts).toMatchObject({ coaches: 1, coachesAccredited: 1 });
  });
});

describe("community reports", () => {
  const get = async (kind: string) => (await report(req(url(kind, "year=2027&season=2026")), ctx("club", "c1", { kind }))).json();
  it("families, catchment, safety and engagement load for a club", async () => {
    current.data.members![0]!.address = { postcode: "4031", suburb: "Kedron", state: "QLD" };
    current.data.club_incidents = [{ clubId: "c1", occurredAt: "2026-09-01T00:00:00Z", category: "property", severity: "low", status: "reported" }];
    current.data.member_injuries = [{ clubId: "c1", occurredAt: "2026-09-02T00:00:00Z", bodyPart: "knee", severity: "minor", status: "active" }];
    current.data.training_sessions = [{ clubId: "c1", startAt: "2026-09-03T08:00:00Z", status: "completed", attendance: [{ memberId: "m1", status: "present" }] }];
    const f = await get("families"); expect(f.data.registered).toBe(2);
    const c = await get("catchment"); expect(c.data.total).toBe(2); expect(c.data.noAddress).toBe(1);
    const s = await get("safety"); expect(s.data.incidents.total).toBe(1); expect(s.data.injuries.total).toBe(1);
    const e = await get("engagement"); expect(e.data.training).toMatchObject({ sessions: 1, attendancePct: 100 });
  });
  it("need report access, not finance", async () => {
    perms = { finance: true, reports: false };
    for (const k of ["families", "catchment", "safety", "engagement"]) expect((await report(req(url(k)), ctx("club", "c1", { kind: k }))).status).toBe(403);
  });
});

describe("journey reports", () => {
  const get = async (kind: string) => (await report(req(url(kind, "year=2027&season=2027")), ctx("club", "c1", { kind }))).json();
  it("channels: counts how people registered", async () => {
    (current.data["club-registrations"] as Record<string, unknown>[]).push({ memberId: "m2", seasonYear: "2027", clubId: "c1", status: "active", roleIds: ["player"], channel: "online", registeredDate: "2026-10-05T01:00:00Z" });
    const j = await get("channels");
    expect(j.data.people).toBe(1);
    expect(j.data.channels[0]).toMatchObject({ channel: "online", people: 1 });
    expect(j.data.timing.peakMonth).toBe("Oct");
  });
  it("leaving: lists who did not come back and records a reason", async () => {
    // 2026 registrations exist for m1 (c1); none for 2027, so m1 has not come back
    const list = await (await getLeaving(req("x/leaving?season=2027"), ctx("club", "c1"))).json();
    expect(list.lapsed.map((x: { memberId: string }) => x.memberId)).toContain("m1");
    expect((await putLeaving(req("x/leaving", "PUT", { memberId: "m1", season: "2027", reason: "moved" }), ctx("club", "c1"))).status).toBe(200);
    const j = await get("leaving");
    expect(j.data.withReason).toBe(1);
    expect(j.data.byReason[0]).toMatchObject({ id: "moved", count: 1 });
    expect(JSON.stringify(j.data)).not.toContain("m1");
    expect((await putLeaving(req("x/leaving", "PUT", { memberId: "m1", season: "2027", reason: "bogus" }), ctx("club", "c1"))).status).toBe(400);
    expect((await putLeaving(req("x/leaving", "PUT", { memberId: "nobody", season: "2027", reason: "moved" }), ctx("club", "c1"))).status).toBe(400);
    expect((await putLeaving(req("x/leaving", "PUT", { memberId: "m1", season: "2027", reason: "" }), ctx("club", "c1"))).status).toBe(200);
    expect((await get("leaving")).data.withReason).toBe(0);
  });
  it("leaving needs report access", async () => {
    perms = { finance: true, reports: false };
    expect((await getLeaving(req("x/leaving?season=2027"), ctx("club", "c1"))).status).toBe(403);
    expect((await putLeaving(req("x/leaving", "PUT", { memberId: "m1", season: "2027", reason: "moved" }), ctx("club", "c1"))).status).toBe(403);
  });
});

describe("association-only reports", () => {
  const get = async (kind: string, type = "association", id = "a1") => report(req(url(kind, "year=2026&season=2026")), ctx(type, id, { kind }));
  it("load for an association and are refused for a club", async () => {
    current.data.season_competitions = [{ seasonCompetitionId: "sc1", owningAssociationId: "a1", season: "2026", name: "Premier" }];
    current.data.league_fixtures = [{ fixtureId: "f1", seasonCompetitionId: "sc1", owningAssociationId: "a1", status: "completed", result: { resultType: "forfeit" }, umpires: [{ umpireId: "u1", allocationStatus: "accepted" }] }];
    current.data.umpire_match_payment_lines = [{ associationId: "a1", seasonCompetitionId: "sc1", fixtureId: "f1", amountCents: 5000, status: "pending" }];
    const c = await (await get("competition")).json(); expect(c.data.totals).toMatchObject({ fixtures: 1, forfeits: 1 }); expect(c.data.rows[0].name).toBe("Premier");
    const m = await (await get("assocmoney")).json(); expect(m.data.umpires).toMatchObject({ totalCents: 5000, games: 1 });
    const o = await (await get("officiating")).json(); expect(o.data).toMatchObject({ games: 1, short: 1 });
    for (const k of ["competition", "assocmoney", "officiating"]) expect((await get(k, "club", "c1")).status).toBe(403);
  });
  it("association money needs finance access, the others report access", async () => {
    perms = { finance: false, reports: true };
    expect((await get("assocmoney")).status).toBe(403);
    expect((await get("competition")).status).toBe(200);
    perms = { finance: true, reports: false };
    expect((await get("competition")).status).toBe(403);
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
    expect(saved.map((s: { kind: string }) => s.kind).sort()).toEqual(["cash", "catchment", "channels", "checkouts", "counts", "engagement", "families", "forecast", "leaving", "money", "mostgames", "officials", "playerload", "privacyclock", "reach", "reminders", "safety", "sales", "sitestats", "squads", "targets", "volunteers"]);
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
    expect(all).toHaveLength(22);
    expect(all[0].data).toBeUndefined();
    expect((await (await listArchive(req("x/archive?kind=money"), ctx("club", "c1"))).json()).snapshots).toHaveLength(1);
    perms = { finance: false, reports: true };
    expect((await (await listArchive(req("x/archive"), ctx("club", "c1"))).json()).snapshots.map((s: { kind: string }) => s.kind).sort()).toEqual(["catchment", "channels", "checkouts", "counts", "engagement", "families", "forecast", "leaving", "mostgames", "officials", "playerload", "privacyclock", "reach", "safety", "sitestats", "squads", "targets", "volunteers"]);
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
    expect(first.saved).toBe(2 * 22 + 30); // every report for two clubs and an association; plus the league table
    const again = await (await call("s3cret")).json();
    expect(again).toMatchObject({ saved: 0, organisationsProcessed: 0 });
    expect(current.data.report_snapshots!.every((s) => s.auto === true && s.createdBy === "system")).toBe(true);
    vi.unstubAllEnvs();
  });
});

describe("who may open which report", () => {
  it("keeps safety and privacy reports from a coach, but not counts for a registrar", async () => {
    perms = { finance: false, reports: true };
    sessionRole = "coach";
    expect((await report(req(url("safety")), ctx("club", "c1", { kind: "safety" }))).status).toBe(403);
    expect((await report(req(url("squads")), ctx("club", "c1", { kind: "squads" }))).status).toBe(200);
    sessionRole = "registrar";
    expect((await report(req(url("counts")), ctx("club", "c1", { kind: "counts" }))).status).toBe(200);
    expect((await report(req(url("safety")), ctx("club", "c1", { kind: "safety" }))).status).toBe(403);
    sessionRole = "club-committee";
    expect((await report(req(url("safety")), ctx("club", "c1", { kind: "safety" }))).status).toBe(200);
  });
  it("lists only the reports this role may open, and says who can see each", async () => {
    perms = { finance: false, reports: true };
    sessionRole = "coach";
    const j = await (await accessList(req("x/access"), ctx("club", "c1"))).json();
    expect(j.kinds).toContain("squads");
    expect(j.kinds).not.toContain("safety");
    expect(j.kinds).not.toContain("sales");
    expect(j.canEdit).toBe(false);
    expect(j.who.squads).toMatch(/Coach/);
    sessionRole = "club-admin";
    const a = await (await accessList(req("x/access"), ctx("club", "c1"))).json();
    expect(a.kinds).toContain("safety");
    expect(a.canEdit).toBe(true);
  });
});

describe("public figures", () => {
  it("shows nothing until an administrator chooses figures, then only those large enough", async () => {
    expect((await (await publicGet(req("public/figures"))).json()).figures).toEqual([]);
    const put = await putFigures(req("x/public-figures", "PUT", { enabled: ["members", "teams", "nope"] }), ctx("club", "c1"));
    expect(put.status).toBe(200);
    expect((await put.json()).enabled).toEqual(["members", "teams"]);
    // the fixture club has two members and two teams: both are under the minimum, so nothing is public
    expect((await (await publicGet(req("public/figures"))).json()).figures).toEqual([]);
    const j = await (await getFigures(req("x/public-figures"), ctx("club", "c1"))).json();
    const members = j.preview.find((r: { key: string }) => r.key === "members");
    expect(members.enabled).toBe(true);
    expect(members.shown).toBe(false);
  });
  it("refuses a coach changing what is public", async () => {
    sessionRole = "coach";
    expect((await putFigures(req("x/public-figures", "PUT", { enabled: ["members"] }), ctx("club", "c1"))).status).toBe(403);
  });
});

describe("share links", () => {
  const saveOne = async (kind: string) => (await (await saveArchive(req("x/archive", "POST", { kinds: [kind], year: 2026, season: "2026" }), ctx("club", "c1"))).json()).saved[0].snapshotId as string;
  const open = (token: string) => openShared(req(`public/report-share/${token}`), { params: Promise.resolve({ token }) });

  it("makes a private link that opens one saved report, then can be switched off", async () => {
    const id = await saveOne("counts");
    const made = (await makeShare(req("x/share", "POST", { snapshotId: id, days: 7 }), ctx("club", "c1")))!;
    expect(made.status).toBe(201);
    const { token, shareId } = await made.json();
    expect(token.length).toBeGreaterThanOrEqual(40);
    const seen = await (await open(token)).json();
    expect(seen.organisation).toBe("Northside HC");
    expect(seen.sheets.length).toBeGreaterThan(0);
    // only a hash is stored, never the token itself
    expect(JSON.stringify(current.db.collection("report_shares"))).not.toContain(token);
    const list = await (await listShares(req("x/share"), ctx("club", "c1")))!.json();
    expect(list.shares[0].active).toBe(true);
    expect(list.shares[0].tokenHash).toBeUndefined();
    expect((await revokeShare(req(`x/share?shareId=${shareId}`, "DELETE"), ctx("club", "c1")))!.status).toBe(200);
    expect((await open(token)).status).toBe(404);
  });
  it("refuses unknown tokens and reports that could list people", async () => {
    expect((await open("a".repeat(43))).status).toBe(404);
    expect((await open("short")).status).toBe(404);
    const id = await saveOne("safety");
    expect((await makeShare(req("x/share", "POST", { snapshotId: id }), ctx("club", "c1")))!.status).toBe(400);
  });
  it("only administrators and committee can share", async () => {
    const id = await saveOne("counts");
    sessionRole = "registrar";
    expect((await makeShare(req("x/share", "POST", { snapshotId: id }), ctx("club", "c1")))!.status).toBe(403);
  });
  it("a link stops working after its expiry date", async () => {
    const id = await saveOne("counts");
    const { token } = await (await makeShare(req("x/share", "POST", { snapshotId: id, days: 1 }), ctx("club", "c1")))!.json();
    await current.db.collection("report_shares").updateMany({}, { $set: { expiresAt: "2020-01-01T00:00:00.000Z" } });
    expect((await open(token)).status).toBe(404);
  });
});

describe("older report pages listed from Insights", () => {
  it("lists only the older pages this role can open, and club health only for associations", async () => {
    sessionRole = "club-admin";
    const club = await (await accessList(req("x/access"), ctx("club", "c1"))).json();
    const hrefs = club.others.map((o: { href: string }) => o.href);
    expect(hrefs).toContain("/admin/reports");
    expect(hrefs).not.toContain("/admin/club-health");
    const assoc = await (await accessList(req("x/access"), ctx("association", "a1"))).json();
    expect(assoc.others.map((o: { href: string }) => o.href)).toContain("/admin/club-health");
    sessionRole = "umpire";
    const u = await (await accessList(req("x/access"), ctx("club", "c1"))).json();
    expect(u.others.map((o: { href: string }) => o.href)).not.toContain("/admin/books");
  });
});

describe("senior access", () => {
  it("a person with financial reporting rights is not held back by a report's role list, whatever their role is called", async () => {
    perms = { finance: true, reports: true };
    sessionRole = "some-custom-role";
    expect((await report(req(url("safety")), ctx("club", "c1", { kind: "safety" })))!.status).toBe(403);
    seniorPerm = true;
    expect((await report(req(url("safety")), ctx("club", "c1", { kind: "safety" })))!.status).toBe(200);
  });
});
