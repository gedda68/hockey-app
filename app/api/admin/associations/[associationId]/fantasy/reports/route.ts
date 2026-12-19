/**
 * Association side: reported nicknames in this association's fantasy leagues.
 *   GET  → one row per reported person per league (reporters are never named)
 *   POST { reportId, action: "hide" | "unhide" | "dismiss" } → hide the person from this league's boards, put them back, or dismiss the reports
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { decideReport, reportsForAssociation } from "@/lib/fantasy/moderation";

type Params = { params: Promise<{ associationId: string }> };
const PERMS = ["competitions.manage", "competitions.fixtures"] as const;

export async function GET(request: NextRequest, { params }: Params): Promise<NextResponse> {
  try {
    const areaDenied = await areaGuard("competitions", "GET");
    if (areaDenied) return areaDenied;
    const { response } = await requireAnyPermission(request, [...PERMS]);
    if (response) return response;
    const { associationId } = await params;
    const scope = await requireResourceAccess(request, "association", associationId);
    if (scope.response) return scope.response;
    return NextResponse.json({ reports: await reportsForAssociation(await getDatabase(), associationId) });
  } catch (e) {
    console.error("fantasy reports GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

async function POST_handler(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const areaDenied = await areaGuard("competitions", "POST");
  if (areaDenied) return areaDenied;
  try {
    const { user, response } = await requireAnyPermission(request, [...PERMS]);
    if (response) return response;
    const { associationId } = await params;
    const scope = await requireResourceAccess(request, "association", associationId);
    if (scope.response) return scope.response;
    const b = (await request.json().catch(() => null)) as { reportId?: unknown; action?: unknown } | null;
    const action = String(b?.action ?? "");
    if (!["hide", "unhide", "dismiss"].includes(action)) return NextResponse.json({ error: "Choose hide, unhide or dismiss" }, { status: 400 });
    const r = await decideReport(await getDatabase(), { associationId, reportId: String(b?.reportId ?? ""), action: action as "hide", by: String(user.userId ?? "") });
    return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: r.status });
  } catch (e) {
    console.error("fantasy reports POST error:", e);
    return NextResponse.json({ error: "Failed to save" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
