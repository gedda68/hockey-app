// GET /api/admin/insights/{club|association}/{id}/pack?year=&season= — one workbook for the board pack or AGM,
// with every report this person may see on its own sheet.
import { auditedExport } from "@/lib/audit/auditedExport";
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { rateLimitResponse } from "@/lib/rateLimit";
import { buildReport, insightAccess, KINDS, kindAllowed, orgName, paramsFrom, xlsxHeaders } from "@/lib/insights/server";
import { toWorkbook } from "@/lib/insights/files";

async function GET_handler(request: NextRequest, ctx: { params: Promise<{ scopeType: string; scopeId: string }> }) {
  const limited = rateLimitResponse(request, "insights-pack");
  if (limited) return limited;
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return acc.res;
  try {
    const p = paramsFrom(request);
    const sheets = [];
    for (const kind of KINDS) if (await kindAllowed(acc.a, kind, "GET", areaGuard)) sheets.push(...(await buildReport(acc.a.db, acc.a.scope, kind, p)).sheets);
    if (!sheets.length) return NextResponse.json({ error: "You don't have access to any reports here" }, { status: 403 });
    const name = await orgName(acc.a.db, acc.a.scope);
    return new NextResponse(new Uint8Array(toWorkbook(sheets, `${name}: board pack, financial year ${p.year}, season ${p.season}`)), { headers: xlsxHeaders(`${name}-board-pack-${p.year}`) });
  } catch (e) {
    console.error("insight pack error:", e);
    return NextResponse.json({ error: "Could not build the pack" }, { status: 500 });
  }
}

export const GET = auditedExport(GET_handler, { report: "insight-board-pack", label: "Board pack (every report this person may see)", level: "personal" });
