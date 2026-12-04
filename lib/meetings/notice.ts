// lib/meetings/notice.ts — delivering the notice of a meeting.
// Every member with an email address gets the notice by email, because the constitution requires notice to members
// whatever their notification settings. Members who have turned on SMS, WhatsApp or push for nominations are reached
// through the notification engine, which also puts it in everyone's in-app inbox.

import type { Db } from "mongodb";
import { sendEmail } from "@/lib/email/client";
import { googleCalendarUrl } from "@/lib/meetings/meetings";
import { membersWithExtraChannelsFilter } from "@/lib/notifications/cronFilter";
import { refreshForMember } from "@/lib/notifications/engine";
import type { MeetingDoc } from "@/lib/meetings/nominate";
import { MEETINGS } from "@/lib/meetings/server";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" });
const dayOnly = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Brisbane" }) : "");

/** Everyone the meeting is for: a club's members, or every member of the clubs in an association. */
export async function audienceFilter(db: Db, meeting: Pick<MeetingDoc, "orgType" | "orgId">): Promise<Record<string, unknown>> {
  const refs = new Set<string>([meeting.orgId]);
  let assoc = "";
  if (meeting.orgType === "club") {
    const c = await db.collection("clubs").findOne({ $or: [{ id: meeting.orgId }, { clubId: meeting.orgId }, { slug: meeting.orgId }] }, { projection: { id: 1, clubId: 1, slug: 1 } });
    for (const v of [c?.id, c?.clubId, c?.slug]) if (v) refs.add(String(v));
  } else {
    assoc = meeting.orgId;
    const clubs = await db.collection("clubs").find({ $or: [{ parentAssociationId: meeting.orgId }, { associationId: meeting.orgId }] }, { projection: { id: 1, clubId: 1, slug: 1 } }).limit(500).toArray();
    for (const c of clubs) for (const v of [c.id, c.clubId, c.slug]) if (v) refs.add(String(v));
  }
  const ids = [...refs];
  const or: Record<string, unknown>[] = [{ "membership.clubId": { $in: ids } }, { clubId: { $in: ids } }];
  if (assoc) or.push({ "membership.associationId": assoc }, { associationId: assoc });
  return { $or: or, archived: { $ne: true }, deletedAt: { $exists: false } };
}

export function noticeEmail(m: MeetingDoc, origin: string, orgName: string, amended = false) {
  const link = `${origin}/admin/my-meetings?meetingId=${encodeURIComponent(m.meetingId)}`;
  const kind = m.kind === "agm" ? "Annual General Meeting" : "Special meeting";
  const positions = m.positions.map((p) => `<li>${esc(p.title)}${p.seats > 1 ? ` (${p.seats} places)` : ""} &ndash; ${p.remainderEnds ? `remainder of term to ${esc(dayOnly(p.remainderEnds))}` : p.termYears > 1 ? `${p.termYears}-year term` : "1 year"}</li>`).join("");
  const gcal = googleCalendarUrl({ title: m.title, meetingAt: m.meetingAt, location: String(m.location ?? ""), description: String(m.description ?? "") });
  const html = `
    <p><strong>${esc(kind)}: ${esc(m.title)}</strong></p>
    ${amended ? `<p><strong>This replaces the earlier notice. The meeting details have changed.</strong></p>` : ""}
    <p>${esc(orgName)} is calling a ${kind.toLowerCase()} for all members.</p>
    <p><strong>When:</strong> ${esc(when(m.meetingAt))}<br/>${m.location ? `<strong>Where:</strong> ${esc(String(m.location))}<br/>` : ""}${m.onlineLink ? `<strong>Online:</strong> <a href="${esc(String(m.onlineLink))}">${esc(String(m.onlineLink))}</a>` : ""}</p>
    ${m.description ? `<p>${esc(String(m.description)).replace(/\n/g, "<br/>")}</p>` : ""}
    ${positions ? `<p><strong>Positions up for election</strong></p><ul>${positions}</ul><p>Nominations close <strong>${esc(dayOnly(m.nominationsCloseAt))}</strong>. Each nomination needs a nominee, a nominator, a seconder (all financial members) and the nominee&rsquo;s consent. Nominations can also be made from the floor at the meeting.</p>` : ""}
    <p><a href="${link}">Reply, nominate or see the details</a> &middot; <a href="${esc(gcal)}">Add to Google Calendar</a> &middot; <a href="${origin}/api/member/meetings/${encodeURIComponent(m.meetingId)}/ics">Download .ics</a></p>`;
  const text = `${kind}: ${m.title}\n${orgName} is calling a ${kind.toLowerCase()}.\nWhen: ${when(m.meetingAt)}${m.location ? `\nWhere: ${m.location}` : ""}\n${m.positions.length ? `Positions: ${m.positions.map((p) => p.title).join(", ")}\nNominations close ${dayOnly(m.nominationsCloseAt)}.\n` : ""}Reply or nominate: ${link}`;
  return { subject: `${amended ? "Amended notice" : "Notice"} of ${kind.toLowerCase()}: ${m.title}`, html, text: (amended ? "AMENDED NOTICE - this replaces the earlier notice.\n" : "") + text };
}

/** Sends the notice. Runs after the response, so it records what happened on the meeting when it finishes. */
export async function deliverMeetingNotice(db: Db, meeting: MeetingDoc, origin: string, amended = false): Promise<{ emailed: number; noEmail: number; failed: number }> {
  const stats = { emailed: 0, noEmail: 0, failed: 0 };
  try {
    const org = await db.collection(meeting.orgType === "club" ? "clubs" : "associations").findOne(
      { $or: [{ id: meeting.orgId }, { clubId: meeting.orgId }, { associationId: meeting.orgId }, { slug: meeting.orgId }] }, { projection: { name: 1 } });
    const orgName = String(org?.name ?? "Your club");
    const mail = noticeEmail(meeting, origin, orgName, amended);
    const members = await db.collection("members").find(await audienceFilter(db, meeting), { projection: { memberId: 1, contact: 1 } }).limit(20000).toArray();
    const emails = new Map<string, string>();
    for (const m of members) {
      const e = String((m.contact as Record<string, unknown> | undefined)?.primaryEmail ?? (m.contact as Record<string, unknown> | undefined)?.email ?? "").trim().toLowerCase();
      if (e && e.includes("@")) emails.set(e, String(m.memberId)); else stats.noEmail++;
    }
    const list = [...emails.keys()];
    for (let i = 0; i < list.length; i += 10) {
      const res = await Promise.allSettled(list.slice(i, i + 10).map((to) => sendEmail({ to, ...mail })));
      for (const r of res) { if (r.status === "fulfilled" && r.value.success) stats.emailed++; else stats.failed++; }
    }
    // SMS, WhatsApp and push go through each member's own notification settings.
    const extras = await db.collection("members").find({ $and: [await audienceFilter(db, meeting), membersWithExtraChannelsFilter()] }, { projection: { memberId: 1 } }).limit(5000).toArray();
    for (const m of extras) await refreshForMember(db, String(m.memberId), new Date(), true).catch(() => undefined);
  } catch (e) {
    console.error("meeting notice delivery error:", e);
  }
  await db.collection(MEETINGS).updateOne({ meetingId: meeting.meetingId }, { $set: { noticeDelivery: { ...stats, finishedAt: new Date().toISOString() } } });
  return stats;
}
