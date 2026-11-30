/**
 * GET /api/admin/club-health[?clubId=]
 * A club's data-quality report: what's missing or wrong on member records, teams and incident reports.
 * Needs read access to Reports (matrix) or a club-running login role.
 */

import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { canViewReports, reportClub } from "@/lib/auth/reportsGate";
import { buildClubHealth } from "@/lib/health/clubReport";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const db = await getDatabase();

    if (!(await canViewReports(db, session))) return NextResponse.json({ error: "You don't have access to this area" }, { status: 403 });

    const club = await reportClub(session, new URL(request.url).searchParams.get("clubId"));
    if ("error" in club) return NextResponse.json({ error: club.error }, { status: club.status });
    const clubId = club.clubId;

    return NextResponse.json(await buildClubHealth(db, clubId));
  } catch (e) {
    console.error("club-health GET error:", e);
    return NextResponse.json({ error: "Failed to run the check" }, { status: 500 });
  }
}
