import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { salesReport } from "@/lib/insights/sales";
import { moneyReport } from "@/lib/insights/money";
import { countsHistory, countsRows } from "@/lib/insights/counts";
import { clubFlags, clubLeague, leagueSummary, type ClubFacts } from "@/lib/insights/league";
import { countsSheets, leagueSheets, moneySheets, salesSheets, toCsv, toWorkbook } from "@/lib/insights/files";
import type { Row } from "@/lib/finance/books";

const line = (productId: string, productName: string, variantId: string, qty: number, grossCents: number, tierLabel = "Standard") => ({ productId, productName, variantId, qty, grossCents, tierLabel });
const ord = (orderId: string, status: string, totalCents: number, lines: unknown[], over: Record<string, unknown> = {}) => ({ orderId, status, totalCents, gstCents: Math.round(totalCents / 11), createdAt: "2026-03-10T02:00:00Z", paidMethod: "stripe", buyer: { isMember: true }, lines, ...over });
const now = new Date("2026-12-01T00:00:00Z");

describe("salesReport", () => {
  const orders = [
    ord("o1", "paid", 12000, [line("p1", "Hoodie", "L", 1, 8000), line("p2", "Dinner", "adult", 1, 4000, "Early bird")]),
    ord("o2", "fulfilled", 8000, [line("p1", "Hoodie", "M", 1, 8000)], { buyer: { isMember: false }, paidMethod: "payid", createdAt: "2026-04-02T02:00:00Z" }),
    ord("o3", "awaiting_payment", 5000, [line("p1", "Hoodie", "L", 1, 5000)]),
    ord("o4", "cancelled", 9000, [line("p1", "Hoodie", "L", 1, 9000)]),
    ord("o5", "refunded", 7000, [line("p1", "Hoodie", "L", 1, 7000)]),
    ord("o6", "paid", 99900, [line("p1", "Hoodie", "L", 9, 99900)], { createdAt: "2025-01-01T00:00:00Z" }), // before the period
  ];
  const r = salesReport({
    orders, now, from: "2025-07-01", to: "2026-06-30",
    products: [{ productId: "p1", name: "Hoodie", kind: "merch" }, { productId: "p2", name: "Dinner", kind: "event" }],
    stock: [{ productId: "p1", variantId: "L", label: "L", limit: 5, remaining: 2, sold: 3 }, { productId: "p1", variantId: "M", label: "M", limit: 5, remaining: 4, sold: 1 }, { productId: "p2", variantId: "adult", label: "Adult", limit: null, remaining: null, sold: 1 }],
    tickets: [
      { productId: "p2", orderId: "o1", status: "checked_in", tierLabel: "Early bird", eventName: "Dinner", eventDate: "2026-06-01T09:00:00Z" },
      { productId: "p2", orderId: "o1", status: "valid", tierLabel: "Adult", eventName: "Dinner", eventDate: "2026-06-01T09:00:00Z" },
      { productId: "p2", orderId: "o3", status: "valid", tierLabel: "Adult", eventName: "Dinner", eventDate: "2026-06-01T09:00:00Z" },
      { productId: "p2", orderId: "o4", status: "void", tierLabel: "Adult", eventName: "Dinner", eventDate: "2026-06-01T09:00:00Z" },
    ],
  });
  it("counts only paid and fulfilled orders as sales, inside the period", () => {
    expect(r.totals).toMatchObject({ orders: 2, items: 3, grossCents: 20000, memberOrders: 1, publicOrders: 1, averageOrderCents: 10000, pendingOrders: 1, pendingCents: 5000, cancelledOrders: 1, refundedOrders: 1, refundedCents: 7000 });
  });
  it("breaks sales down by product, month, and how people paid", () => {
    expect(r.byProduct.map((p) => [p.name, p.qty, p.grossCents, p.kind])).toEqual([["Hoodie", 2, 16000, "merch"], ["Dinner", 1, 4000, "event"]]);
    expect(r.byProduct[0]).toMatchObject({ memberQty: 1, publicQty: 1 });
    expect(r.byProduct[1].tiers).toEqual([{ label: "Early bird", qty: 1 }]);
    expect(r.byMonth).toEqual([{ month: "2026-03", orders: 1, grossCents: 12000 }, { month: "2026-04", orders: 1, grossCents: 8000 }]);
    expect(r.payMix.map((p) => [p.method, p.sharePct])).toEqual([["stripe", 60], ["payid", 40]]);
  });
  it("lists low stock first", () => {
    expect(r.stock[0]).toMatchObject({ product: "Hoodie", variant: "L", remaining: 2, low: true });
    expect(r.stock.find((s) => s.variant === "Adult")).toMatchObject({ remaining: null, low: false });
  });
  it("works out event turnout, no-shows and unpaid tickets", () => {
    expect(r.events[0]).toMatchObject({ name: "Dinner", sold: 3, checkedIn: 1, noShows: 1, unpaid: 1, voided: 1, turnoutPct: 33.3 });
  });
  it("does not call a future event's absentees no-shows", () => {
    const f = salesReport({ orders, now: new Date("2026-05-01T00:00:00Z"), from: "2025-07-01", to: "2026-06-30", tickets: [{ productId: "p2", orderId: "o1", status: "valid", eventDate: "2026-06-01T09:00:00Z" }] });
    expect(f.events[0]).toMatchObject({ noShows: 0, turnoutPct: null });
  });
});

const row = (direction: "income" | "expense", categoryId: string, grossCents: number, gstCents = 0): Row => ({ id: `${categoryId}${grossCents}`, date: "2026-03-01", direction, categoryId, description: "", grossCents, gstCents, source: "manual" });

describe("moneyReport", () => {
  const rows = [row("income", "inc-registration", 60000), row("income", "inc-nomination", 10000), row("income", "inc-merchandise", 22000, 2000), row("income", "inc-sponsorship", 8000), row("expense", "exp-umpires", 30000), row("expense", "exp-venue", 20000)];
  const m = moneyReport(rows, { players: 50, teams: 4 });
  it("totals income and costs net of GST", () => {
    expect(m).toMatchObject({ incomeCents: 98000, expenseCents: 50000, resultCents: 48000 });
  });
  it("shows what funds the organisation by purpose and category", () => {
    expect(m.incomeByPurpose.map((s) => [s.label, s.sharePct])).toEqual([["Registration and fees", 71.4], ["Shop, canteen and hire", 20.4], ["Sponsors, grants and fundraising", 8.2]]);
    expect(m.income[0]).toMatchObject({ label: "Registration fees", cents: 60000 });
    expect(m.topSourcePct).toBe(61.2);
    expect(m.expenses.map((s) => s.label)).toEqual(["Umpires", "Venue and pitch hire"]);
  });
  it("works out cost per player and whether fees cover it", () => {
    expect(m.perPlayer).toMatchObject({ players: 50, teams: 4, costCents: 1000, incomeCents: 1960, feeIncomeCents: 1400, costPerTeamCents: 12500 });
    expect(m.feesCoverCostPct).toBe(140);
  });
  it("leaves per-player figures empty when there are no players", () => {
    const e = moneyReport(rows);
    expect(e.perPlayer.costCents).toBeNull();
    expect(e.feesCoverCostPct).toBeNull();
  });
});

describe("countsHistory", () => {
  const people = new Map([["a", { gender: "Female", dob: "2014-05-01" }], ["b", { gender: "Male", dob: "2014-06-01" }], ["c", { gender: "Male", dob: "1990-01-01" }], ["d", { gender: "", dob: "" }]]);
  const regs = [
    { memberId: "a", season: "2025", roles: ["player"] }, { memberId: "b", season: "2025", roles: ["player"] }, { memberId: "c", season: "2025", roles: ["coach"] },
    { memberId: "a", season: "2026", roles: ["player"] }, { memberId: "a", season: "2026", roles: ["umpire"] }, { memberId: "c", season: "2026", roles: ["player"] }, { memberId: "d", season: "2026", roles: ["volunteer"] },
  ];
  const h = countsHistory(regs, people, ["2026", "2025"]);
  it("counts each person once a season, oldest season first", () => {
    expect(h.seasons.map((s) => [s.season, s.members.total, s.players.total])).toEqual([["2025", 3, 2], ["2026", 3, 2]]);
  });
  it("splits by gender, age group and both", () => {
    const s25 = h.seasons[0];
    expect(s25.members.byGender).toEqual({ Female: 1, Male: 2, Other: 0, Unknown: 0 });
    expect(s25.players.byAge).toEqual({ "Under 12": 2 });
    expect(s25.players.byGenderAge["Under 12"]).toEqual({ Female: 1, Male: 1, Other: 0, Unknown: 0 });
    expect(h.seasons[1].members.byGender.Unknown).toBe(1);
    expect(h.ageGroups).toEqual(expect.arrayContaining(["Under 12", "Under 14", "Masters 35+", "Unknown"]));
  });
  it("flattens to rows with an all-ages line per season and group", () => {
    const rows = countsRows(h);
    expect(rows[0]).toEqual(["Season", "Group", "Age group", "Female", "Male", "Other", "Unknown", "Total"]);
    expect(rows).toContainEqual(["2025", "Players", "All ages", 1, 1, 0, 0, 2]);
    expect(rows).toContainEqual(["2026", "All members", "All ages", 1, 1, 0, 1, 3]);
  });
});

const club = (over: Partial<ClubFacts> = {}): ClubFacts => ({ clubId: "c", name: "Club", members: 100, membersPrevious: 100, players: 80, teams: 4, teamsUnderMinimum: 0, smallestSquad: 14, coaches: 4, coachesAccredited: 3, umpires: 3, firstAiders: 2, billedCents: 100000, collectedCents: 95000, overdueCents: 5000, ...over });

describe("club league", () => {
  it("flags the gaps that matter before the season", () => {
    expect(clubFlags(club())).toEqual([]);
    expect(clubFlags(club({ members: 85, membersPrevious: 100 }))).toContain("shrinking");
    expect(clubFlags(club({ members: 95, membersPrevious: 100 }))).not.toContain("shrinking");
    expect(clubFlags(club({ teamsUnderMinimum: 1 }))).toContain("short-squads");
    expect(clubFlags(club({ coaches: 0, coachesAccredited: 0 }))).toEqual(["no-coach"]);
    expect(clubFlags(club({ coachesAccredited: 0 }))).toEqual(["coach-not-accredited"]);
    expect(clubFlags(club({ umpires: 0, firstAiders: 0 }))).toEqual(["no-umpire", "no-first-aid"]);
    expect(clubFlags(club({ overdueCents: 25000 }))).toContain("fees-overdue");
    expect(clubFlags(club({ teams: 0, coaches: 0, umpires: 0, firstAiders: 0 }))).toEqual(["no-teams"]);
  });
  it("ranks the healthiest club first and ties share a rank", () => {
    const rows = clubLeague([club({ clubId: "b", name: "Bad", coaches: 0, coachesAccredited: 0, teamsUnderMinimum: 2, overdueCents: 40000 }), club({ clubId: "a", name: "Alpha" }), club({ clubId: "z", name: "Zeta" })]);
    expect(rows.map((r) => [r.name, r.rank, r.tier])).toEqual([["Alpha", 1, "healthy"], ["Zeta", 1, "healthy"], ["Bad", 3, "watch"]]);
    expect(rows[2].score).toBe(50);
    expect(rows[0]).toMatchObject({ changePct: 0, collectedPct: 95, overduePct: 5 });
  });
  it("summarises for the association", () => {
    const rows = clubLeague([club(), club({ clubId: "x", name: "X", members: 80, membersPrevious: 100, umpires: 0 })]);
    expect(leagueSummary(rows)).toMatchObject({ clubs: 2, members: 180, shrinking: 1, noUmpire: 1, healthy: 2 });
  });
});

describe("files", () => {
  const sales = salesReport({ orders: [], from: "2026-01-01", to: "2026-12-31" });
  it("writes one sheet per report part, and a workbook that reads back", () => {
    const sheets = [...salesSheets(sales), ...moneySheets(moneyReport([]), "FY2027"), ...leagueSheets(clubLeague([club()])), ...countsSheets(countsHistory([], new Map(), []))];
    expect(sheets.map((s) => s.name)).toEqual(["Sales summary", "Sales by product", "Stock", "Event turnout", "Money by purpose", "Club league", "Member and player counts"]);
    const wb = XLSX.read(toWorkbook(sheets, "Test Club: board pack"), { type: "buffer" });
    expect(wb.SheetNames[0]).toBe("Contents");
    expect(wb.SheetNames).toHaveLength(8);
    expect(XLSX.utils.sheet_to_json(wb.Sheets["Club league"], { header: 1 })[1]).toEqual(expect.arrayContaining([1, "Club"]));
  });
  it("quotes csv cells and defuses spreadsheet formulas", () => {
    const csv = toCsv([["a,b", "=HYPERLINK(\"x\")", 3], ["q\"uote", "ok", 1.5]]);
    expect(csv).toContain('"a,b"');
    expect(csv).toContain("'=HYPERLINK");
    expect(csv.endsWith("\r\n")).toBe(true);
  });
  it("defuses formulas in the workbook too", () => {
    const wb = XLSX.read(toWorkbook([{ name: "S", rows: [["=1+1", "fine"]] }], "t"), { type: "buffer" });
    expect(XLSX.utils.sheet_to_json(wb.Sheets["S"], { header: 1 })[0]).toEqual(["'=1+1", "fine"]);
  });
});
