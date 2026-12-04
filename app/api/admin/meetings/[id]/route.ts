/**
 * GET   /api/admin/meetings/[id]   → the meeting, its nominations (private eligibility result for managers) and RSVP counts
 * PATCH /api/admin/meetings/[id]   { action: "update" | "send-notice" | "cancel" | "run-check" | "publish-candidates" | "set-minutes", ... }
 *   send-notice        checks the notice period, opens nominations, and makes the club-wide pop-up appear
 *   run-check          the Returning Officer's eligibility check; nominees found ineligible are told privately
 *   publish-candidates shows the valid candidate list to members
 */
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { after, NextRequest, NextResponse } from "next/server";
import { deliverMeetingNotice } from "@/lib/meetings/notice";
import { managerContext, MEETINGS, NOMINATIONS, RSVPS, evaluateNomination } from "@/lib/meetings/server";
import { checkNotice, nominationsCloseAt, type MeetingPurpose } from "@/lib/meetings/meetings";
import { managerView, type MeetingDoc, type NominationDoc } from "@/lib/meetings/nominate";
import { cleanPositions } from "@/lib/meetings/server";

type Ctx = { params: Promise<{ id: string }> };

async function load(c: Exclude<Awaited<ReturnType<typeof managerContext>>, { error: unknown }>, id: string) {
  return (await c.db.collection(MEETINGS).findOne({ meetingId: id, orgType: c.org.orgType, orgId: c.org.orgId }, { projection: { _id: 0 } })) as MeetingDoc | null;
}

export async function GET(_r: NextRequest, { params }: Ctx) {
  try {
    const c = await managerContext();
    if ("error" in c) return c.error;
    const meeting = await load(c, (await params).id);
    if (!meeting) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    const noms = (await c.db.collection(NOMINATIONS).find({ meetingId: meeting.meetingId }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).toArray()) as unknown as NominationDoc[];
    const rsvps = await c.db.collection(RSVPS).aggregate([{ $match: { meetingId: meeting.meetingId } }, { $group: { _id: "$response", n: { $sum: 1 } } }]).toArray();
    return NextResponse.json({ meeting, nominations: noms.map(managerView), rsvps: Object.fromEntries(rsvps.map((r) => [r._id, r.n])) });
  } catch (e) {
    console.error("meeting get error:", e);
    return NextResponse.json({ error: "Failed to load the meeting" }, { status: 500 });
  }
}

async function PATCH_handler(request: NextRequest, { params }: Ctx) {
  try {
    const c = await managerContext();
    if ("error" in c) return c.error;
    const meeting = await load(c, (await params).id);
    if (!meeting) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const col = c.db.collection(MEETINGS);
    const done = (set: Record<string, unknown>) => col.updateOne({ meetingId: meeting.meetingId }, { $set: set });
    if (meeting.resultsDeclaredAt && b.action !== "set-minutes") return NextResponse.json({ error: "Results have been declared; this meeting is closed" }, { status: 409 });
    if (meeting.status === "cancelled") return NextResponse.json({ error: "This meeting was cancelled" }, { status: 409 });

    switch (b.action) {
      case "update": {
        if (meeting.status !== "draft") return NextResponse.json({ error: "A meeting that has had its notice sent can't be edited. Cancel it and call another." }, { status: 409 });
        const set: Record<string, unknown> = {};
        for (const k of ["title", "location", "onlineLink", "description"] as const) if (k in b) set[k] = String(b[k] ?? "").slice(0, k === "description" ? 2000 : 200);
        if ("quorum" in b) set.quorum = Math.max(0, Math.round(Number(b.quorum) || 0));
        if ("meetingAt" in b) {
          const at = new Date(String(b.meetingAt));
          if (Number.isNaN(at.getTime()) || at <= new Date()) return NextResponse.json({ error: "Set a future meeting date and time" }, { status: 400 });
          set.meetingAt = at.toISOString();
          set.nominationsCloseAt = nominationsCloseAt(meeting.kind, at)?.toISOString();
        }
        if ("positions" in b) {
          const p = cleanPositions(b.positions, c.org.orgType, c.org.orgId);
          if (!p.ok) return NextResponse.json({ error: p.error }, { status: 400 });
          set.positions = p.positions;
        }
        if (Object.keys(set).length === 0) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
        await done(set);
        return NextResponse.json({ ok: true });
      }
      case "send-notice": {
        if (meeting.status !== "draft") return NextResponse.json({ error: "The notice has already been sent" }, { status: 409 });
        const n = checkNotice(meeting.purpose as MeetingPurpose, meeting.meetingAt);
        if (!n.ok) return NextResponse.json({ error: n.error }, { status: 400 });
        const sentAt = new Date().toISOString();
        await done({ status: "noticed", noticeSentAt: sentAt, noticeSentBy: c.me, noticeDelivery: { pending: true } });
        // Email to every member, and SMS, WhatsApp and push to those who have them on, after the response.
        const origin = request.nextUrl.origin;
        after(() => deliverMeetingNotice(c.db, { ...meeting, status: "noticed", noticeSentAt: sentAt }, origin));
        return NextResponse.json({ ok: true });
      }
      case "cancel":
        await done({ status: "cancelled", cancelledAt: new Date().toISOString() });
        return NextResponse.json({ ok: true });
      case "run-check": {
        const noms = (await c.db.collection(NOMINATIONS).find({ meetingId: meeting.meetingId, status: "active" }).toArray()) as unknown as NominationDoc[];
        let ineligible = 0;
        for (const n of noms) {
          const pos = meeting.positions.find((p) => p.positionId === n.positionId);
          if (!pos) continue;
          const ev = await evaluateNomination(c.db, { orgType: meeting.orgType, orgId: meeting.orgId }, meeting, pos, n.nomineeId);
          if (!ev) continue;
          if (!ev.eligible) ineligible++;
          await c.db.collection(NOMINATIONS).updateOne({ nominationId: n.nominationId }, { $set: { eligibility: { eligible: ev.eligible, code: ev.code }, checkedAt: new Date().toISOString() } });
        }
        await done({ eligibilityCheckedAt: new Date().toISOString() });
        return NextResponse.json({ ok: true, checked: noms.length, ineligible });
      }
      case "publish-candidates":
        if (!meeting.eligibilityCheckedAt) return NextResponse.json({ error: "Run the eligibility check before publishing the candidate list" }, { status: 400 });
        await done({ candidatesPublishedAt: new Date().toISOString() });
        return NextResponse.json({ ok: true });
      case "set-minutes":
        await done({
          minutesUrl: String(b.minutesUrl ?? "").slice(0, 500), minutesConfirmedAt: b.confirmed ? new Date().toISOString() : null,
          attendance: Math.max(0, Math.round(Number(b.attendance) || 0)), chair: String(b.chair ?? "").slice(0, 120), quorumConfirmed: !!b.quorumConfirmed,
        });
        return NextResponse.json({ ok: true });
      default:
        return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
  } catch (e) {
    console.error("meeting patch error:", e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
export const PATCH = auditedRoute(PATCH_handler);
