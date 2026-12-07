/**
 * POST /api/admin/meetings/[id]/results/complete  { nominationId, memberId }
 * An elected nominee who wasn't a member has now joined the club. Link their membership and give them the role for the
 * term that was declared. They must be a current financial member.
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { managerContext, MEETINGS, NOMINATIONS, isFinancial } from "@/lib/meetings/server";
import { electPerson } from "@/lib/meetings/elect";
import { isValid, type MeetingDoc, type NominationDoc } from "@/lib/meetings/nominate";

async function POST_handler(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const areaDenied = await areaGuard("comms", "POST");
  if (areaDenied) return areaDenied;

  try {
    const c = await managerContext();
    if ("error" in c) return c.error;
    const meeting = (await c.db.collection(MEETINGS).findOne({ meetingId: (await params).id, orgType: c.org.orgType, orgId: c.org.orgId }, { projection: { _id: 0 } })) as (MeetingDoc & { results?: { positionId: string; method: string; elected: { nominationId?: string; status: string; name?: string; memberId?: string; error?: string }[] }[] }) | null;
    if (!meeting?.resultsDeclaredAt) return NextResponse.json({ error: "Results haven't been declared for this meeting" }, { status: 409 });
    const b = (await request.json().catch(() => ({}))) as { nominationId?: string; memberId?: string };
    const n = (await c.db.collection(NOMINATIONS).findOne({ nominationId: String(b.nominationId ?? ""), meetingId: meeting.meetingId })) as unknown as NominationDoc | null;
    const row = meeting.results?.find((r) => r.elected.some((e) => e.nominationId === b.nominationId && e.status === "needs-membership"));
    if (!n || !row || !isValid(n)) return NextResponse.json({ error: "That election is not waiting on a membership" }, { status: 404 });
    const memberId = String(b.memberId ?? "");
    if (!memberId || !(await isFinancial(c.db, memberId))) return NextResponse.json({ error: "They need to be a current financial member first" }, { status: 400 });
    const pos = meeting.positions.find((p) => p.positionId === row.positionId);
    if (!pos) return NextResponse.json({ error: "Position not found" }, { status: 404 });
    const by = { access: c.access, isSuperAdmin: c.isSuper, memberId: c.me, name: c.session.name };
    const r = await electPerson(c.db, by, c.me, meeting, pos, memberId, n.nomineeName, row.method as "unopposed" | "ballot" | "floor");
    if (r.status === "failed") return NextResponse.json({ error: r.error }, { status: 400 });
    await c.db.collection(NOMINATIONS).updateOne({ nominationId: n.nominationId }, { $set: { nomineeId: memberId, linkedAt: new Date().toISOString() } });
    await c.db.collection(MEETINGS).updateOne(
      { meetingId: meeting.meetingId },
      { $set: { "results.$[r].elected.$[e].status": r.status, "results.$[r].elected.$[e].memberId": memberId } },
      { arrayFilters: [{ "r.positionId": row.positionId }, { "e.nominationId": n.nominationId }] },
    );
    return NextResponse.json({ ok: true, status: r.status });
  } catch (e) {
    console.error("complete election error:", e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
export const POST = auditedRoute(POST_handler);
