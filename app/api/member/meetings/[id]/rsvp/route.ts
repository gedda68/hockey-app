/** POST /api/member/meetings/[id]/rsvp  { response: "attending" | "apologies" } — accept the meeting (or send apologies). */
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { memberContext, invitedMeetings } from "@/lib/meetings/audience";
import { RSVPS } from "@/lib/meetings/server";

async function POST_handler(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const c = await memberContext();
    if (!c) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const id = (await params).id;
    const b = (await request.json().catch(() => ({}))) as { response?: string };
    if (b.response !== "attending" && b.response !== "apologies") return NextResponse.json({ error: "Reply attending or apologies" }, { status: 400 });
    const m = (await invitedMeetings(c.db, c.refs)).find((x) => x.meetingId === id);
    if (!m) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    await c.db.collection(RSVPS).updateOne(
      { meetingId: id, memberId: c.me },
      { $set: { response: b.response, at: new Date().toISOString(), memberName: `${c.member.personalInfo?.firstName ?? ""} ${c.member.personalInfo?.lastName ?? ""}`.trim() } },
      { upsert: true },
    );
    return NextResponse.json({ ok: true, response: b.response });
  } catch (e) {
    console.error("meeting rsvp error:", e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
export const POST = auditedRoute(POST_handler);
