// GET /api/admin/export-log
//   ?range=3m|6m|12m|all  or  ?from=2026-01-01&to=2026-03-31          the days to look at (dates win; default last 3 months)
//   &person= &report= &type=csv|xlsx|pdf|json|ics|zip|other &level=counts|organisation|personal|sensitive|public &role= &text=
//   &associationId= &clubId= &limit=100 &before=<iso>                 narrowing and paging
//   &download=csv                                                      the filtered log as a spreadsheet (this download is itself logged)
// Who took which data out, and when. Platform administrators see everything, association administrators their association and
// its clubs, club administrators their club. The files themselves are never stored.
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requireAnyPermission } from "@/lib/auth/middleware";
import { userCanAccessAssociationResource, userCanAccessClubResource } from "@/lib/auth/resourceAccessDb";
import { auditedExport } from "@/lib/audit/auditedExport";
import { EXPORT_LOG, LEVELS, LEVEL_LABEL, RANGE_LABEL, buildExportFilter, logToCsv, resolveRange, summarise, type ExportEntry } from "@/lib/audit/exportLog";

const SUMMARY_CAP = 5000;
const FILE_CAP = 20000;

async function GET_handler(request: NextRequest) {
  const { response } = await requireAnyPermission(request, ["system.manage", "association.view", "club.view"]);
  if (response) return response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const sp = new URL(request.url).searchParams;
  const get = (k: string) => sp.get(k)?.trim() || undefined;
  const range = resolveRange({ range: get("range"), from: get("from"), to: get("to") });
  if (!range.ok) return NextResponse.json({ error: range.error }, { status: 400 });
  const db = await getDatabase();
  const built = await buildExportFilter(
    { role: session.role, associationId: session.associationId, clubId: session.clubId },
    { from: range.from, to: range.to, person: get("person"), report: get("report"), format: get("type"), level: get("level"), role: get("role"), text: get("text"), associationId: get("associationId"), clubId: get("clubId"), before: get("before") },
    {
      associationOk: (id) => userCanAccessAssociationResource(session, id),
      clubOk: (id) => userCanAccessClubResource(session, id),
      clubsOfAssociation: async (id) => (await db.collection("clubs").find({ parentAssociationId: id }).project({ id: 1 }).toArray()).map((c) => String(c.id)),
    },
  );
  if (!built.ok) return NextResponse.json({ error: built.error }, { status: built.status });

  const download = get("download") === "csv";
  const cap = download ? FILE_CAP : SUMMARY_CAP;
  const found = (await db.collection(EXPORT_LOG).find(built.filter, { projection: { _id: 0 } }).sort({ at: -1 }).limit(cap + 1).toArray()) as unknown as ExportEntry[];
  const truncated = found.length > cap;
  const all = truncated ? found.slice(0, cap) : found;
  if (download) {
    return new NextResponse(logToCsv(all), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="export-log-${range.from ?? "start"}-to-${range.to ?? "today"}.csv"`, "Cache-Control": "no-store" } });
  }
  const limit = Math.min(Math.max(parseInt(get("limit") ?? "100", 10) || 100, 1), 500);
  const page = all.slice(0, limit);
  return NextResponse.json({
    range: { key: range.range, label: RANGE_LABEL[range.range], from: range.from ?? null, to: range.to ?? null },
    entries: page, next: all.length > limit ? page[page.length - 1].at : null,
    summary: summarise(all), summaryTruncated: truncated, roles: [...new Set(all.map((e) => e.role).filter(Boolean))].sort(),
    levels: LEVELS.map((l) => ({ key: l, label: LEVEL_LABEL[l] })),
  });
}

export const GET = auditedExport(GET_handler, { report: "export-log", label: "Export log", level: "personal" });
