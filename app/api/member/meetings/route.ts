/**
 * GET /api/member/meetings
 * AGMs and special meetings called for the member's club (and its association): when and where, the positions up for
 * election, whether nominations are open, the member's own reply, and links for nominating, replying and the calendar.
 * Drives the club-wide pop-up and the My meetings page. Candidate names appear once the Returning Officer publishes them.
 */
import { NextRequest, NextResponse } from "next/server";
import { memberContext, invitedMeetings, publicView } from "@/lib/meetings/audience";
import { NOMINATIONS, RSVPS } from "@/lib/meetings/server";
import { isValid, type NominationDoc } from "@/lib/meetings/nominate";

export async function GET(request: NextRequest) {
  try {
    const c = await memberContext();
    if (!c) return NextResponse.json({ meetings: [] });
    const origin = request.nextUrl.origin;
    const list = await invitedMeetings(c.db, c.refs, request.nextUrl.searchParams.get("all") === "1");
    const ids = list.map((m) => m.meetingId);
    const [mine, noms] = await Promise.all([
      c.db.collection(RSVPS).find({ meetingId: { $in: ids }, memberId: c.me }).toArray(),
      c.db.collection(NOMINATIONS).find({ meetingId: { $in: ids }, status: "active" }, { projection: { _id: 0 } }).toArray() as unknown as Promise<NominationDoc[]>,
    ]);
    const meetings = list.map((m) => {
      const v = publicView(m, origin);
      const mineN = noms.filter((n) => [n.nomineeId, n.nominatorId, n.seconderId].includes(c.me));
      const candidates = m.candidatesPublishedAt
        ? m.positions.map((p) => ({ positionId: p.positionId, title: p.title, names: noms.filter((n) => n.positionId === p.positionId && isValid(n)).map((n) => n.nomineeName) }))
        : null;
      return {
        ...v,
        myRsvp: (mine.find((r) => r.meetingId === m.meetingId)?.response as string | undefined) ?? null,
        myNominationsPending: mineN.filter((n) => n.nomineeId === c.me && n.consent === "pending").length + mineN.filter((n) => n.seconderId === c.me && !n.seconded).length,
        candidates,
      };
    });
    return NextResponse.json({ meetings });
  } catch (e) {
    console.error("member meetings error:", e);
    return NextResponse.json({ meetings: [] });
  }
}
