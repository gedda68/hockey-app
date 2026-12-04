/** GET /api/member/meetings/[id]/ics — a calendar entry for the meeting (Apple, Outlook, and Google import). */
import { NextRequest, NextResponse } from "next/server";
import { memberContext, invitedMeetings } from "@/lib/meetings/audience";
import { buildCalendar } from "@/lib/calendar/ics";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const c = await memberContext();
    if (!c) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const id = (await params).id;
    const m = (await invitedMeetings(c.db, c.refs, true)).find((x) => x.meetingId === id);
    if (!m) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    const start = new Date(m.meetingAt);
    const body = buildCalendar({
      name: m.title, now: new Date(),
      items: [{ uid: `${m.meetingId}@hockey-app`, title: m.title, start, end: new Date(start.getTime() + 2 * 3600_000), location: [m.location, m.onlineLink].filter(Boolean).join(" · ") || undefined, description: String(m.description ?? "") || undefined, alarmMinutes: 1440 }],
    });
    return new NextResponse(body, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="${m.meetingId}.ics"` } });
  } catch (e) {
    console.error("meeting ics error:", e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
