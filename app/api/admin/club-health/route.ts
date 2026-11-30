/**
 * GET /api/admin/club-health[?clubId=]
 * A club's data-quality report: what's missing or wrong on member records, teams and incident reports.
 * Needs read access to Reports (matrix) or a club-running login role.
 */

import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { memberBelongsToClubFilter } from "@/lib/rosters/memberClubQuery";
import { canViewReports, reportClub } from "@/lib/auth/reportsGate";
import { assessClub } from "@/lib/health/clubHealth";
import { assessCompliance } from "@/lib/health/compliance";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const db = await getDatabase();

    if (!(await canViewReports(db, session))) return NextResponse.json({ error: "You don't have access to this area" }, { status: 403 });

    const club = await reportClub(session, new URL(request.url).searchParams.get("clubId"));
    if ("error" in club) return NextResponse.json({ error: club.error }, { status: club.status });
    const clubId = club.clubId;

    const [members, teams, openIncidents, holders] = await Promise.all([
      db.collection("members").find(memberBelongsToClubFilter(clubId), { projection: { memberId: 1, personalInfo: 1, address: 1, country: 1, contact: 1, emergencyContacts: 1, membership: 1, status: 1, roles: 1, blueCard: 1, family: 1 } }).limit(5000).toArray(),
      db.collection("teams").find({ clubId, status: { $ne: "archived" } }, { projection: { teamId: 1, name: 1, displayName: 1, roster: 1 } }).limit(500).toArray(),
      db.collection("club_incidents").countDocuments({ clubId, status: { $ne: "closed" } }),
      db.collection("members").find({ roleHoldings: { $elemMatch: { orgId: clubId, roleKey: { $in: ["club:head-coach", "club:assistant-coach", "club:team-manager"] } } } }, { projection: { roleHoldings: 1, memberId: 1, personalInfo: 1 } }).limit(2000).toArray(),
    ]);
    const memberIds = members.map((m) => String(m.memberId));
    const coachIds = new Set(holders.map((h) => String(h._id)));
    const [credentials, consents, privacyRequests, incidents] = await Promise.all([
      db.collection("member_credentials").find({ clubId, status: { $in: ["verified", "pending"] } }, { projection: { memberId: 1, memberName: 1, kind: 1, scheme: 1, label: 1, status: 1, expiresOn: 1, createdAt: 1 } }).limit(5000).toArray(),
      db.collection("guardian_consents").find({ memberId: { $in: memberIds } }).limit(5000).toArray(),
      db.collection("privacy_requests").find({ clubId }).limit(1000).toArray(),
      db.collection("privacy_incidents").find({ clubId }).limit(200).toArray(),
    ]);
    const staff = holders.map((h) => { const m = members.find((x) => String(x._id) === String(h._id)); return m ? { memberId: String(m.memberId), name: `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim() } : null; }).filter((x): x is { memberId: string; name: string } => !!x);
    void coachIds;
    const extra = assessCompliance({ credentials, staff, members, consents, privacyRequests, incidents });
    const staffHoldings = holders.flatMap((h) => ((h.roleHoldings ?? []) as Record<string, unknown>[]).filter((x) => x.orgId === clubId));
    return NextResponse.json(assessClub({ members, teams, openIncidents, staffHoldings, extra }));
  } catch (e) {
    console.error("club-health GET error:", e);
    return NextResponse.json({ error: "Failed to run the check" }, { status: 500 });
  }
}
