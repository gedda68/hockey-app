/**
 * GET   /api/admin/meetings/[id]   → the meeting, its nominations (private eligibility result for managers) and RSVP counts
 * PATCH /api/admin/meetings/[id]   { action: "update" | "send-notice" | "cancel" | "run-check" | "publish-candidates" | "set-minutes", ... }
 *   send-notice        checks the notice period, opens nominations, and makes the club-wide pop-up appear
 *   run-check          the Returning Officer's eligibility check; nominees found ineligible are told privately
 *   publish-candidates shows the valid candidate list to members
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { after, NextRequest, NextResponse } from "next/server";
import { deliverMeetingNotice } from "@/lib/meetings/notice";
import { managerContext, MEETINGS, NOMINATIONS, RSVPS, evaluateNomination } from "@/lib/meetings/server";
import { activeClubMembers, clubRefsFor } from "@/lib/meetings/people";
import { checkNotice, nominationsCloseAt, type MeetingPurpose } from "@/lib/meetings/meetings";
import { evaluateNewPerson, managerView, type MeetingDoc, type NominationDoc } from "@/lib/meetings/nominate";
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
  const areaDenied = await areaGuard("comms", "PATCH");
  if (areaDenied) return areaDenied;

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
        const sent = meeting.status === "noticed";
        const set: Record<string, unknown> = {};
        for (const k of ["title", "location", "onlineLink", "description"] as const) if (k in b) set[k] = String(b[k] ?? "").slice(0, k === "description" ? 2000 : 200);
        if ("quorum" in b) set.quorum = Math.max(0, Math.round(Number(b.quorum) || 0));
        let rescheduled = false;
        if ("meetingAt" in b && b.meetingAt) {
          const at = new Date(String(b.meetingAt));
          if (Number.isNaN(at.getTime()) || at <= new Date()) return NextResponse.json({ error: "Set a future meeting date and time" }, { status: 400 });
          if (at.toISOString() !== new Date(meeting.meetingAt).toISOString()) {
            // After the notice, a new date has to give the full notice period again.
            if (sent) {
              const n = checkNotice(meeting.purpose as MeetingPurpose, at.toISOString());
              if (!n.ok) return NextResponse.json({ error: n.error }, { status: 400 });
              rescheduled = true;
              set.noticeAmendedAt = new Date().toISOString();
            }
            set.meetingAt = at.toISOString();
            set.nominationsCloseAt = nominationsCloseAt(meeting.kind, at)?.toISOString();
          }
        }
        if ("positions" in b) {
          if (sent) return NextResponse.json({ error: "The positions can't change after the notice has gone out" }, { status: 409 });
          const p = cleanPositions(b.positions, c.org.orgType, c.org.orgId);
          if (!p.ok) return NextResponse.json({ error: p.error }, { status: 400 });
          // Keep the id of a position that stays, so nominations already logged against it carry on.
          const old = new Map(meeting.positions.map((x) => [x.roleKey, x.positionId]));
          const next = p.positions.map((x) => ({ ...x, positionId: old.get(x.roleKey) ?? x.positionId }));
          const dropped = meeting.positions.filter((x) => !next.some((y) => y.positionId === x.positionId));
          if (dropped.length) {
            const n = await c.db.collection(NOMINATIONS).countDocuments({ meetingId: meeting.meetingId, positionId: { $in: dropped.map((x) => x.positionId) }, status: "active" });
            if (n > 0) return NextResponse.json({ error: "A position with nominations can't be removed. Withdraw its nominations first." }, { status: 409 });
          }
          set.positions = next;
        }
        if (Object.keys(set).length === 0) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
        await done(set);
        // A new date means members are emailed an amended notice.
        if (rescheduled) { const origin = request.nextUrl.origin; after(() => deliverMeetingNotice(c.db, { ...meeting, ...set } as typeof meeting, origin, true)); }
        return NextResponse.json({ ok: true, rescheduled });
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
          const ev = n.nomineeId ? await evaluateNomination(c.db, { orgType: meeting.orgType, orgId: meeting.orgId }, meeting, pos, n.nomineeId) : { name: n.nomineeName, ...evaluateNewPerson(pos, n.nominee?.dateOfBirth, meeting.meetingAt) };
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
      case "set-minutes": {
        const chairId = String(b.chairId ?? "");
        const attendeeIds = Array.isArray(b.attendeeIds) ? (b.attendeeIds as unknown[]).map(String).slice(0, 3000) : [];
        const all = [...new Set([...attendeeIds, ...(chairId ? [chairId] : [])])];
        const apologyIds = Array.isArray(b.apologyIds) ? [...new Set((b.apologyIds as unknown[]).map(String))].slice(0, 3000) : [];
        if (apologyIds.some((id) => all.includes(id))) return NextResponse.json({ error: "Someone is listed as both present and an apology" }, { status: 400 });
        const check = await activeClubMembers(c.db, await clubRefsFor(c.db, meeting.orgId), [...all, ...apologyIds]);
        if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
        const attendees = [...new Set(attendeeIds)].map((id) => ({ memberId: id, name: check.names.get(id) ?? id }));
        // Members present counts everyone listed plus the Chair, once each.
        const attendance = all.length;
        const quorum = Number(meeting.quorum ?? 0);
        await done({
          minutesUrl: String(b.minutesUrl ?? "").slice(0, 500), minutesConfirmedAt: b.confirmed ? new Date().toISOString() : null,
          attendees, attendance, apologies: apologyIds.map((id) => ({ memberId: id, name: check.names.get(id) ?? id })), chairId, chair: chairId ? check.names.get(chairId) ?? "" : "",
          quorumConfirmed: quorum > 0 ? attendance >= quorum : !!b.quorumConfirmed,
        });
        return NextResponse.json({ ok: true, attendance });
      }
      default:
        return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
  } catch (e) {
    console.error("meeting patch error:", e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
export const PATCH = auditedRoute(PATCH_handler);
