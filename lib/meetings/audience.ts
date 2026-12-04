// lib/meetings/audience.ts — which meetings a signed-in member is invited to, and what they may see of each.

import type { Db } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { audienceRefs, MEETINGS } from "@/lib/meetings/server";
import { googleCalendarUrl, meetingPhase, showsPopup } from "@/lib/meetings/meetings";
import type { MeetingDoc } from "@/lib/meetings/nominate";

export async function memberContext() {
  const session = await getSession();
  if (!session) return null;
  const db = await getDatabase();
  const me = await resolveSessionMemberId(db, session);
  if (!me) return null;
  const member = await db.collection("members").findOne({ memberId: me }, { projection: { memberId: 1, personalInfo: 1, membership: 1, clubId: 1 } });
  if (!member) return null;
  const refs = await audienceRefs(db, member, session);
  return { db, session, me, member, refs };
}

/** Meetings (club and its association) whose notice has gone out, that haven't finished. */
export async function invitedMeetings(db: Db, refs: string[], includeAll = false) {
  if (refs.length === 0) return [] as MeetingDoc[];
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const docs = (await db.collection(MEETINGS).find({ orgId: { $in: refs }, status: { $in: ["noticed", "held"] }, meetingAt: { $gte: since } }, { projection: { _id: 0 } }).sort({ meetingAt: 1 }).limit(20).toArray()) as unknown as MeetingDoc[];
  return includeAll ? docs : docs.filter((m) => m.status === "noticed");
}

export function linksFor(origin: string, m: MeetingDoc) {
  const id = encodeURIComponent(m.meetingId);
  return {
    nominate: `/admin/my-meetings?meetingId=${id}&nominate=1`,
    meeting: `/admin/my-meetings?meetingId=${id}`,
    google: googleCalendarUrl({ title: m.title, meetingAt: m.meetingAt, location: String(m.location ?? ""), description: String(m.description ?? "") }),
    ics: `${origin}/api/member/meetings/${id}/ics`,
  };
}

export function publicView(m: MeetingDoc, origin: string) {
  const phase = meetingPhase(m);
  return {
    meetingId: m.meetingId, orgType: m.orgType, orgId: m.orgId, kind: m.kind, purpose: m.purpose, title: m.title, meetingAt: m.meetingAt,
    location: m.location, onlineLink: m.onlineLink, description: m.description, quorum: m.quorum,
    nominationsCloseAt: m.nominationsCloseAt, phase, nominationsOpen: phase === "nominations-open", popup: showsPopup(m),
    positions: m.positions.map((p) => ({ positionId: p.positionId, title: p.title, seats: p.seats, termYears: p.termYears, executive: p.executive, remainderEnds: p.remainderEnds })),
    links: linksFor(origin, m),
  };
}
