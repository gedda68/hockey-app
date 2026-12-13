// GET /api/admin/insights/{club|association}/{id}/archive/{snapshotId}[?format=csv|xlsx&sheet=0] — a saved report, exactly as it was.
import { auditedExport } from "@/lib/audit/auditedExport";
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { insightAccess, kindAllowed, parseKind, SNAPSHOTS, xlsxHeaders } from "@/lib/insights/server";
import { toCsv, toWorkbook, type Sheet } from "@/lib/insights/files";

async function GET_handler(request: NextRequest, ctx: { params: Promise<{ scopeType: string; scopeId: string; snapshotId: string }> }) {
  const acc = await insightAccess(request, ctx.params);
  if (!acc.ok) return acc.res;
  const { snapshotId } = await ctx.params;
  const doc = await acc.a.db.collection(SNAPSHOTS).findOne({ snapshotId, scopeType: acc.a.scope.type, scopeId: acc.a.scope.id }, { projection: { _id: 0 } });
  const kind = parseKind(String(doc?.kind));
  if (!doc || !kind) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await kindAllowed(acc.a, kind, "GET", areaGuard))) return NextResponse.json({ error: "You don't have access to this report" }, { status: 403 });
  const sheets = (doc.sheets ?? []) as Sheet[];
  const format = request.nextUrl.searchParams.get("format");
  const stamp = String(doc.createdAt).slice(0, 10);
  if (format === "csv" && sheets.length) {
    const i = Math.max(0, Math.min(sheets.length - 1, Number(request.nextUrl.searchParams.get("sheet")) || 0));
    return new NextResponse(toCsv(sheets[i].rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${kind}-${stamp}.csv"` } });
  }
  if (format === "xlsx" && sheets.length) return new NextResponse(new Uint8Array(toWorkbook(sheets, `${doc.organisation}: ${doc.title} (saved ${stamp})`)), { headers: xlsxHeaders(`${doc.organisation}-${kind}-${stamp}`) });
  const { sheets: _s, ...rest } = doc; void _s;
  return NextResponse.json({ snapshot: rest });
}

export const GET = auditedExport(GET_handler, { report: "insight-archive", label: "Saved insight report", level: "personal" });
