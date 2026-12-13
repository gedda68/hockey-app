// POST /api/admin/credentials/import  { csv, associationId?, confirm?: boolean }
// Reads a HockeyEd (eTrainU) accreditation report. Without `confirm` it only previews: who matched, which courses still need
// mapping, what would be added or renewed. With `confirm` it saves the new and renewed accreditations as verified.
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { loadOrgTree } from "@/lib/auth/accountServer";
import { parseCsvToRows } from "@/lib/bulk-import/csvParse";
import { VERIFIER_ROLES } from "@/lib/credentials/rules";
import { detectColumns } from "@/lib/credentials/hockeyEdImport";
import { MAX_ROWS, previewImport, saveImport } from "@/lib/credentials/hockeyEdServer";

const MAX_CHARS = 3_000_000;

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("training", "POST");
  if (areaDenied) return areaDenied;
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!Object.values(VERIFIER_ROLES).some((r) => r.includes(session.role))) return NextResponse.json({ error: "Only the association's verifying offices can import accreditations." }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as { csv?: string; associationId?: string; confirm?: boolean };
  const associationId = body.associationId || session.associationId || "";
  if (!associationId) return NextResponse.json({ error: "Choose an association" }, { status: 400 });
  if (session.role !== "super-admin") { const g = await assertScopeMatch(session, "association", associationId); if (g) return g; }
  const csv = String(body.csv ?? "");
  if (!csv.trim()) return NextResponse.json({ error: "Paste or choose the HockeyEd accreditation report (CSV)." }, { status: 400 });
  if (csv.length > MAX_CHARS) return NextResponse.json({ error: "That file is too big. Split it into smaller reports." }, { status: 413 });
  const rows = parseCsvToRows(csv);
  if (!rows.length) return NextResponse.json({ error: "No rows found. The first line must be the column headings." }, { status: 422 });
  if (rows.length > MAX_ROWS) return NextResponse.json({ error: `Up to ${MAX_ROWS} rows at a time.` }, { status: 413 });
  const cols = detectColumns(rows[0]);
  const missing = [!cols.course && "course or accreditation name", !cols.achievedOn && "date achieved", !(cols.memberNumber || cols.email || ((cols.firstName || cols.name) && cols.dob)) && "member number, email, or name with date of birth"].filter(Boolean);
  if (missing.length) return NextResponse.json({ error: `The file is missing a column for: ${missing.join("; ")}. Found columns: ${Object.keys(rows[0]).join(", ")}.`, columns: Object.keys(rows[0]) }, { status: 422 });

  const db = (await clientPromise).db(dbName());
  const tree = await loadOrgTree(db);
  const preview = await previewImport(db, tree, associationId, rows, session.role);
  if (!body.confirm) return NextResponse.json({ ...preview, columns: cols, rows: preview.rows.slice(0, 1500) });
  const saved = await saveImport(db, associationId, preview.rows, { userId: session.userId, name: session.name });
  return NextResponse.json({ ok: true, ...saved, counts: preview.counts, unmapped: preview.unmapped.length });
}

export const POST = auditedRoute(POST_handler);
