// lib/meetings/candidates.ts — meeting notifications for the member's inbox (and, through the engine, email, SMS, WhatsApp and push).
// Pure: the engine loads the meetings, replies and nominations and stores what comes out.

import type { Candidate } from "@/lib/notifications/candidates";
import { meetingPhase, type MeetingKind, type MeetingStatus } from "@/lib/meetings/meetings";

export interface MeetingLike {
  meetingId: string; orgType: "club" | "association"; orgId: string; kind: MeetingKind; title: string; meetingAt: string; location?: string;
  status: MeetingStatus; nominationsCloseAt?: string; noticeSentAt?: string; candidatesPublishedAt?: string; resultsDeclaredAt?: string;
}
export interface MyNomination { nominationId: string; meetingId: string; position: string; nomineeId: string; seconderId: string; consent: string; seconded: boolean }

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" });
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "long", timeZone: "Australia/Brisbane" }) : "");

export function meetingCandidates(meetings: MeetingLike[], rsvps: Map<string, string>, mine: MyNomination[], memberId: string, now: Date): Candidate[] {
  const out: Candidate[] = [];
  for (const m of meetings) {
    if (m.status !== "noticed" || m.resultsDeclaredAt) continue;
    const phase = meetingPhase(m, now);
    const at = new Date(m.meetingAt).getTime();
    if (at < now.getTime() - 12 * HOUR) continue;
    const level = m.orgType === "association" ? "association" : "club";
    const base = { level, category: "nominations", clubId: m.orgType === "club" ? m.orgId : undefined } as const;
    const link = `/admin/my-meetings?meetingId=${encodeURIComponent(m.meetingId)}`;
    const kind = m.kind === "agm" ? "Annual General Meeting" : "Special meeting";
    const replied = rsvps.get(m.meetingId);
    const expires = new Date(at + DAY).toISOString();

    out.push({ ...base, dedupeKey: `meeting-notice:${m.meetingId}`, type: "meeting-notice", title: `${kind}: ${m.title}`, message: `${when(m.meetingAt)}${m.location ? `, ${m.location}` : ""}.${phase === "nominations-open" ? ` Nominations close ${day(m.nominationsCloseAt)}.` : ""} Reply, add it to your calendar or nominate.`, link, eventAt: m.noticeSentAt ?? m.meetingAt, expiresAt: expires });

    if (phase === "nominations-open" && m.nominationsCloseAt) {
      const left = new Date(m.nominationsCloseAt).getTime() - now.getTime();
      if (left <= 3 * DAY) out.push({ ...base, dedupeKey: `meeting-nominations-closing:${m.meetingId}`, type: "meeting-nominations-closing", title: `Nominations close ${day(m.nominationsCloseAt)}`, message: `Last chance to nominate someone for ${m.title}.`, link: `${link}&nominate=1`, eventAt: m.nominationsCloseAt, expiresAt: m.nominationsCloseAt });
    }
    if (m.candidatesPublishedAt) out.push({ ...base, dedupeKey: `meeting-candidates:${m.meetingId}`, type: "meeting-candidates", title: `Candidates for ${m.title}`, message: "The list of nominees for each position has been published.", link, eventAt: m.candidatesPublishedAt, expiresAt: expires });
    if (at - now.getTime() <= 36 * HOUR && at > now.getTime() && replied !== "apologies") out.push({ ...base, dedupeKey: `meeting-tomorrow:${m.meetingId}`, type: "meeting-tomorrow", title: `${m.title} is ${new Date(at).getTime() - now.getTime() < 18 * HOUR ? "today" : "tomorrow"}`, message: `${when(m.meetingAt)}${m.location ? `, ${m.location}` : ""}.${replied ? "" : " Tell us if you are coming."}`, link, eventAt: m.meetingAt, expiresAt: expires });
  }
  const byMeeting = new Map(meetings.map((m) => [m.meetingId, m]));
  for (const n of mine) {
    const m = byMeeting.get(n.meetingId);
    if (!m || m.status !== "noticed" || m.resultsDeclaredAt) continue;
    const link = `/admin/my-meetings?meetingId=${encodeURIComponent(n.meetingId)}`;
    const base = { level: m.orgType === "association" ? "association" : "club", category: "nominations", clubId: m.orgType === "club" ? m.orgId : undefined } as const;
    if (n.nomineeId === memberId && n.consent === "pending") out.push({ ...base, dedupeKey: `meeting-consent:${n.nominationId}`, type: "meeting-consent", title: `You have been nominated for ${n.position}`, message: `For ${m.title}. Give or decline your consent.`, link, eventAt: m.meetingAt, expiresAt: m.nominationsCloseAt ?? m.meetingAt });
    if (n.seconderId === memberId && !n.seconded) out.push({ ...base, dedupeKey: `meeting-second:${n.nominationId}`, type: "meeting-second", title: `Asked to second a nomination for ${n.position}`, message: `For ${m.title}. Confirm that you second it.`, link, eventAt: m.meetingAt, expiresAt: m.nominationsCloseAt ?? m.meetingAt });
  }
  return out;
}
