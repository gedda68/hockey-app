/**
 * GET /api/admin/meetings/positions-due?meetingAt=ISO
 * The Secretary's positions-due report: every annual position, plus term positions whose holder's term ends at or
 * before this meeting, with who holds them now. Positions with no holder are listed as vacant.
 */
import { NextRequest, NextResponse } from "next/server";
import { managerContext, positionRoles, nameOf, type Holding } from "@/lib/meetings/server";

export async function GET(request: NextRequest) {
  try {
    const c = await managerContext();
    if ("error" in c) return c.error;
    const at = new Date(request.nextUrl.searchParams.get("meetingAt") ?? "");
    const when = Number.isNaN(at.getTime()) ? new Date() : at;
    const members = await c.db.collection("members").find(
      { roleHoldings: { $elemMatch: { orgId: c.org.orgId, orgType: c.org.orgType } } },
      { projection: { memberId: 1, personalInfo: 1, roleHoldings: 1 } },
    ).limit(2000).toArray();
    const rows = positionRoles(c.org.orgType, c.org.orgId).map((p) => {
      const holders = members.flatMap((m) => ((m.roleHoldings as Holding[] | undefined) ?? [])
        .filter((h) => h.roleKey === p.roleKey && h.orgId === c.org.orgId && (!h.status || h.status === "active"))
        .map((h) => ({ memberId: m.memberId, name: nameOf(m), expiresAt: h.expiresAt ?? null, termLabel: h.termLabel ?? null })));
      // No end date means a standing or multi-year role: only holders whose term ends by the meeting are due.
      const due = holders.length === 0 || holders.some((h) => h.expiresAt && new Date(h.expiresAt) <= new Date(when.getTime() + 86_400_000));
      return { ...p, holders, vacant: holders.length === 0, due };
    });
    return NextResponse.json({ meetingAt: when.toISOString(), positions: rows });
  } catch (e) {
    console.error("positions-due error:", e);
    return NextResponse.json({ error: "Failed to build the report" }, { status: 500 });
  }
}
