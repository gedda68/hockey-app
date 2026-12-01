// lib/insights/files.ts
// Downloadable files for board packs and AGMs: one CSV per report, and one workbook with every report on its own sheet.

import * as XLSX from "xlsx";
import { csvCell } from "@/lib/finance/books";
import { countsRows, type CountsHistory } from "@/lib/insights/counts";
import { FLAG_TEXT, type ClubRow } from "@/lib/insights/league";
import type { MoneyReport } from "@/lib/insights/money";
import type { SalesReport } from "@/lib/insights/sales";

export type Cell = string | number;
export type Sheet = { name: string; rows: Cell[][] };
const d = (c: number) => Math.round(c) / 100;

export function salesSheets(r: SalesReport): Sheet[] {
  const t = r.totals;
  return [
    { name: "Sales summary", rows: [["Period", `${r.period.from} to ${r.period.to}`], ["Paid orders", t.orders], ["Items sold", t.items], ["Sales (incl GST)", d(t.grossCents)], ["GST", d(t.gstCents)], ["Average order", d(t.averageOrderCents)], ["Member orders", t.memberOrders], ["Public orders", t.publicOrders], ["Awaiting payment (orders)", t.pendingOrders], ["Awaiting payment ($)", d(t.pendingCents)], ["Cancelled orders", t.cancelledOrders], ["Refunded orders", t.refundedOrders], ["Refunded ($)", d(t.refundedCents)],
      [], ["Month", "Orders", "Sales"], ...r.byMonth.map((m) => [m.month, m.orders, d(m.grossCents)]), [], ["Paid by", "Orders", "Sales", "Share %"], ...r.payMix.map((p) => [p.method, p.orders, d(p.grossCents), p.sharePct])] },
    { name: "Sales by product", rows: [["Product", "Type", "Qty", "Sales (incl GST)", "Member qty", "Public qty", "Price types"], ...r.byProduct.map((p) => [p.name, p.kind, p.qty, d(p.grossCents), p.memberQty, p.publicQty, p.tiers.map((x) => `${x.label} ${x.qty}`).join("; ")])] },
    { name: "Stock", rows: [["Product", "Size / option", "Sold", "Remaining", "Limit", "Low"], ...r.stock.map((s) => [s.product, s.variant, s.sold, s.remaining ?? "no limit", s.limit ?? "no limit", s.low ? "yes" : ""])] },
    { name: "Event turnout", rows: [["Event", "Date", "Tickets", "Checked in", "No-shows", "Unpaid", "Voided", "Turnout %", "Ticket types"], ...r.events.map((e) => [e.name, e.eventDate?.slice(0, 10) ?? "", e.sold, e.checkedIn, e.noShows, e.unpaid, e.voided, e.turnoutPct ?? "", e.tiers.map((x) => `${x.label} ${x.count}`).join("; ")])] },
  ];
}

export function moneySheets(m: MoneyReport, label: string): Sheet[] {
  const pp = m.perPlayer;
  return [{ name: "Money by purpose", rows: [[label], ["Income", d(m.incomeCents)], ["Costs", d(m.expenseCents)], ["Result", d(m.resultCents)], ["Largest source of income %", m.topSourcePct], [],
    ["Income by purpose", "$", "Share %"], ...m.incomeByPurpose.map((s) => [s.label, d(s.cents), s.sharePct]), [], ["Income by category", "$", "Share %"], ...m.income.map((s) => [s.label, d(s.cents), s.sharePct]), [], ["Costs by category", "$", "Share %"], ...m.expenses.map((s) => [s.label, d(s.cents), s.sharePct]), [],
    ["Per player", ""], ["Registered players", pp.players], ["Teams", pp.teams], ["Income per player", pp.incomeCents == null ? "" : d(pp.incomeCents)], ["Cost per player", pp.costCents == null ? "" : d(pp.costCents)], ["Result per player", pp.resultCents == null ? "" : d(pp.resultCents)], ["Fee income per player", pp.feeIncomeCents == null ? "" : d(pp.feeIncomeCents)], ["Cost per team", pp.costPerTeamCents == null ? "" : d(pp.costPerTeamCents)], ["Fees cover cost of playing %", m.feesCoverCostPct ?? ""]] }];
}

export function leagueSheets(rows: ClubRow[]): Sheet[] {
  return [{ name: "Club league", rows: [["Rank", "Club", "Status", "Score", "Members", "Last year", "Change %", "Players", "Teams", "Short squads", "Coaches", "Accredited coaches", "Umpires", "First aiders", "Billed", "Collected", "Overdue", "Gaps"],
    ...rows.map((r) => [r.rank, r.name, r.tier, r.score, r.members, r.membersPrevious, r.changePct ?? "", r.players, r.teams, r.teamsUnderMinimum, r.coaches, r.coachesAccredited, r.umpires, r.firstAiders, d(r.billedCents), d(r.collectedCents), d(r.overdueCents), r.flags.map((f) => FLAG_TEXT[f]).join("; ")])] }];
}

export function countsSheets(h: CountsHistory): Sheet[] { return [{ name: "Member and player counts", rows: countsRows(h) }]; }

export function toCsv(rows: Cell[][]): string {
  return rows.map((r) => r.map((c) => csvCell(typeof c === "number" ? c : String(c ?? ""))).join(",")).join("\r\n") + "\r\n";
}

export function toWorkbook(sheets: Sheet[], title: string): Buffer {
  const wb = XLSX.utils.book_new();
  const cover = XLSX.utils.aoa_to_sheet([[title], [`Generated ${new Date().toISOString().slice(0, 10)}`], [], ["Sheets in this pack"], ...sheets.map((s) => [s.name])]);
  XLSX.utils.book_append_sheet(wb, cover, "Contents");
  const used = new Set(["Contents"]);
  for (const s of sheets) {
    let n = s.name.slice(0, 31).replace(/[\\/?*[\]:]/g, "-"); let i = 2;
    while (used.has(n)) n = `${s.name.slice(0, 28)} ${i++}`;
    used.add(n);
    const ws = XLSX.utils.aoa_to_sheet(s.rows.map((r) => r.map((c) => (typeof c === "string" && /^[=+\-@]/.test(c) ? `'${c}` : c))));
    ws["!cols"] = [{ wch: 32 }, ...Array(20).fill({ wch: 16 })];
    XLSX.utils.book_append_sheet(wb, ws, n);
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
