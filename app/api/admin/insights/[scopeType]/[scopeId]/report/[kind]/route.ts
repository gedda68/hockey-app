// GET /api/admin/insights/{club|association}/{id}/report/{sales|money|league|counts}
//   ?year=2027 (financial year) &season=2027 &from=&to= &minSquad=11 &format=json|csv|xlsx [&sheet=0]
import { auditedExport } from "@/lib/audit/auditedExport";
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { rateLimitResponse } from "@/lib/rateLimit";
import { buildReport, insightAccess, KIND_LABEL, kindAllowed, orgName, paramsFrom, parseKind, xlsxHeaders } from "@/lib/insights/server";
import { toCsv, toWorkbook } from "@/lib/insights/files";

type Ctx = { params: Promise<{ scopeType: string; scopeId: string; kind: string }> };

async function GET_handler(request: NextRequest, ctx: Ctx) {
  const limited = rateLimitResponse(request, "insights-report");
  if (limited) return limited;
  const { kind: k } = await ctx.params;
  const kind = parseKind(k);
  if (!kind) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return acc.res;
  if (!(await kindAllowed(acc.a, kind, "GET", areaGuard))) return NextResponse.json({ error: kind === "league" && acc.a.scope.type !== "association" ? "The club league table is for associations" : "You don't have access to this report" }, { status: 403 });
  try {
    const p = paramsFrom(request);
    const out = await buildReport(acc.a.db, acc.a.scope, kind, p);
    const format = request.nextUrl.searchParams.get("format");
    const name = await orgName(acc.a.db, acc.a.scope);
    if (format === "csv") {
      const i = Math.max(0, Math.min(out.sheets.length - 1, Number(request.nextUrl.searchParams.get("sheet")) || 0));
      return new NextResponse(toCsv(out.sheets[i].rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${kind}-${p.year}.csv"` } });
    }
    if (format === "xlsx") return new NextResponse(new Uint8Array(toWorkbook(out.sheets, `${name}: ${KIND_LABEL[kind]}`)), { headers: xlsxHeaders(`${name}-${kind}-${p.year}`) });
    return NextResponse.json({ kind, label: KIND_LABEL[kind], organisation: name, params: p, data: out.data });
  } catch (e) {
    console.error("insight report error:", e);
    return NextResponse.json({ error: "Could not build the report" }, { status: 500 });
  }
}

const SENSITIVE_KINDS = ["safety"];
const PERSONAL_KINDS = ["officials", "leaving", "squads", "playerload", "mostgames", "volunteers", "fines", "reminders", "checkouts", "fairness"];
const MONEY_KINDS = ["sales", "money", "cash", "assocmoney"];
const kindOf = (p: Record<string, string | string[]>) => String(p.kind ?? "report");

export const GET = auditedExport(GET_handler, {
  report: (p) => `insight-${kindOf(p)}`,
  label: (p) => { const k = parseKind(kindOf(p)); return k ? `Insight report: ${KIND_LABEL[k]}` : "Insight report"; },
  level: (p) => (SENSITIVE_KINDS.includes(kindOf(p)) ? "sensitive" : PERSONAL_KINDS.includes(kindOf(p)) ? "personal" : MONEY_KINDS.includes(kindOf(p)) ? "organisation" : "counts"),
});
