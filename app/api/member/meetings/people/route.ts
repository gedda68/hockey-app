/**
 * GET /api/member/meetings/people?q=smi[&meetingId=MTG-1]
 * Type-ahead over the member records of the meeting's club (all clubs of an association for association meetings):
 * name or member number. Managers search their own organisation; members search the club they belong to.
 * Returns id, name and membership status only. The nominee's own eligibility is still checked when the nomination is saved.
 */
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getDatabase } from "@/lib/mongodb";
import { managerContext, MEETINGS } from "@/lib/meetings/server";
import { memberContext } from "@/lib/meetings/audience";
import { clubRefsFor, searchClubMembers } from "@/lib/meetings/people";

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const q = request.nextUrl.searchParams.get("q") ?? "";
    const meetingId = request.nextUrl.searchParams.get("meetingId") ?? "";
    const db = await getDatabase();

    let orgId = "";
    const mc = await managerContext();
    if (!("error" in mc)) orgId = mc.org.orgId;
    if (meetingId) {
      const meeting = await db.collection(MEETINGS).findOne({ meetingId }, { projection: { orgId: 1 } });
      if (!meeting) return NextResponse.json({ people: [] });
      const allowed = orgId === meeting.orgId || (await (async () => { const m = await memberContext(); return !!m && m.refs.includes(String(meeting.orgId)); })());
      if (!allowed) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
      orgId = String(meeting.orgId);
    } else if (!orgId) {
      const m = await memberContext();
      orgId = m?.refs[0] ?? "";
    }
    if (!orgId) return NextResponse.json({ people: [] });
    return NextResponse.json({ people: await searchClubMembers(db, await clubRefsFor(db, orgId), q) });
  } catch (e) {
    console.error("meeting people search error:", e);
    return NextResponse.json({ people: [] });
  }
}
