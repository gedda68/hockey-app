// GET /api/admin/finance/{club|association}/{id}/report?year=2026[&format=xero|transactions]
// Profit and loss against budget, GST and BAS figures for a financial year; or the Xero statement / full transactions CSV.
import { auditedExport } from "@/lib/audit/auditedExport";
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { basSummary, profitAndLoss, transactionsCsv, xeroStatementCsv, yearLabel } from "@/lib/finance/books";
import { financeScope, loadBudget, loadRows, yearParam } from "@/lib/finance/server";

async function GET_handler(request: NextRequest, ctx: { params: Promise<{ scopeType: string; scopeId: string }> }) {
  const denied = await areaGuard("fees", "GET");
  if (denied) return denied;
  const f = await financeScope(request, ctx.params);
  if (!f.ok) return f.res;
  const year = yearParam(request);
  const [rows, budget] = await Promise.all([loadRows(f.db, f.scope, year), loadBudget(f.db, f.scope, year)]);
  const format = request.nextUrl.searchParams.get("format");
  if (format === "xero" || format === "transactions") {
    const body = format === "xero" ? xeroStatementCsv(rows) : transactionsCsv(rows);
    return new NextResponse(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${format === "xero" ? "xero-statement" : "transactions"}-${f.scope.id.replace(/[^\w-]/g, "")}-FY${year}.csv"` } });
  }
  return NextResponse.json({ year, label: yearLabel(year), report: profitAndLoss(rows, budget), bas: basSummary(rows), count: rows.length });
}

export const GET = auditedExport(GET_handler, { report: "finance-report", label: "Finance report", level: "organisation" });
