import { acceptDeadline } from "@/lib/officiating/acceptDeadline";
// lib/notifications/candidates.ts
// Turns what's coming up (matches, nomination deadlines, events, things waiting on you) into notifications.
// Pure: the engine loads the data and stores what comes out.

import { dayInZone } from "@/lib/member/availability";
import { isTargeted, reaches, type Subject } from "@/lib/announcements/targeting";
import type { Category, Level } from "@/lib/notifications/prefs";

export interface Candidate {
  /** Unique per person: the same thing never notifies twice. */
  dedupeKey: string;
  level: Level;
  category: Category;
  type: string;
  title: string;
  message: string;
  link: string;
  /** When the thing happens or is due (used to order the list). */
  eventAt: string;
  expiresAt: string;
  clubId?: string;
}

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const iso = (ms: number) => new Date(ms).toISOString();

const whenText = (at: string) =>
  new Date(at).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" });

/** Whole days from `fromDay` to `toDay` (both YYYY-MM-DD). */
export const daysBetween = (fromDay: string, toDay: string) => Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / DAY);

// ── Matches ───────────────────────────────────────────────────────────────────

export interface FixtureLike { fixtureId: string; seasonCompetitionId?: string; homeTeamId?: string; awayTeamId?: string; scheduledStart?: string | null; venueName?: string | null; round?: number; status?: string }

export function matchCandidates(
  fixtures: FixtureLike[],
  myTeamIds: Set<string>,
  teamNames: Map<string, string>,
  clubOfTeam: Map<string, string>,
  now: Date,
  withinHours = 72,
  /** For a child's match shown to their guardian: the child's first name. */
  forChild?: { memberId: string; name: string },
): Candidate[] {
  const out: Candidate[] = [];
  const limit = now.getTime() + withinHours * HOUR;
  for (const f of fixtures) {
    if (!f.scheduledStart || (f.status && f.status !== "scheduled")) continue;
    const t = Date.parse(f.scheduledStart);
    if (Number.isNaN(t) || t < now.getTime() || t > limit) continue;
    const mine = myTeamIds.has(String(f.homeTeamId)) ? String(f.homeTeamId) : myTeamIds.has(String(f.awayTeamId)) ? String(f.awayTeamId) : "";
    if (!mine) continue;
    const home = mine === f.homeTeamId;
    const opp = teamNames.get(String(home ? f.awayTeamId : f.homeTeamId)) ?? "TBC";
    const me = teamNames.get(mine) ?? "Your team";
    out.push({
      dedupeKey: `match:${f.fixtureId}:${mine}${forChild ? `:${forChild.memberId}` : ""}`,
      level: "club",
      category: "matches",
      type: "upcoming_match",
      title: `${forChild ? `${forChild.name}: ` : ""}${me} ${home ? "v" : "@"} ${opp}`,
      message: `${whenText(f.scheduledStart)}${f.venueName ? ` at ${f.venueName}` : ""}${f.round ? ` · Round ${f.round}` : ""}`,
      link: "/admin/my-registration",
      eventAt: f.scheduledStart,
      expiresAt: iso(t + 6 * HOUR),
      clubId: clubOfTeam.get(mine),
    });
  }
  return out;
}

// ── Nomination deadlines ──────────────────────────────────────────────────────

export interface WindowLike {
  windowId: string; title: string; scopeType: "club" | "association"; scopeName?: string; closeDate: string;
  gender?: "open" | "male" | "female"; minBirthYear?: number; maxBirthYear?: number; category?: string; status?: string;
}

export function nominationCandidates(
  windows: WindowLike[],
  nominatedWindowIds: Set<string>,
  person: { birthYear?: number | null; gender?: string | null },
  now: Date,
  withinDays = 7,
): Candidate[] {
  const today = dayInZone(now) as string;
  const out: Candidate[] = [];
  for (const w of windows) {
    if (w.status && w.status !== "open") continue;
    if (nominatedWindowIds.has(w.windowId)) continue;
    // Playing windows with an age or gender rule only matter to people who fit it.
    if (person.birthYear && ((w.minBirthYear && person.birthYear < w.minBirthYear) || (w.maxBirthYear && person.birthYear > w.maxBirthYear))) continue;
    const g = String(person.gender ?? "").toLowerCase();
    if (w.gender && w.gender !== "open" && g && g !== w.gender && !(w.gender === "male" && g === "m") && !(w.gender === "female" && g === "f")) continue;
    const left = daysBetween(today, String(w.closeDate).slice(0, 10));
    if (left < 0 || left > withinDays) continue;
    const when = left === 0 ? "closes today" : left === 1 ? "closes tomorrow" : `closes in ${left} days`;
    out.push({
      dedupeKey: `nomination:${w.windowId}:${left <= 1 ? "final" : "soon"}`,
      level: w.scopeType === "association" ? "association" : "club",
      category: "nominations",
      type: "nomination_due",
      title: `Nominations ${when}: ${w.title}`,
      message: `${w.scopeName ? `${w.scopeName} · ` : ""}You haven't nominated yet.`,
      link: "/admin/nominate",
      eventAt: `${String(w.closeDate).slice(0, 10)}T23:59:00+10:00`,
      expiresAt: iso(Date.parse(`${String(w.closeDate).slice(0, 10)}T00:00:00Z`) + 2 * DAY),
    });
  }
  return out;
}

// ── Events ────────────────────────────────────────────────────────────────────

export interface EventLike {
  id?: string; _id?: unknown; title: string; startDate: string | Date; endDate?: string | Date | null; scope?: string;
  organization?: { type?: string; name?: string }; location?: { name?: string; venue?: string } | string | null; status?: string;
}

/** National and international events go to everyone; association-run events to that association; the rest to the club. */
export function eventLevel(e: EventLike): Level {
  if (e.scope === "national" || e.scope === "international") return "global";
  return e.organization?.type === "association" ? "association" : "club";
}

export function eventCandidates(events: EventLike[], now: Date, withinDays = 7): Candidate[] {
  const out: Candidate[] = [];
  const limit = now.getTime() + withinDays * DAY;
  for (const e of events) {
    if (e.status && !["scheduled", "postponed"].includes(e.status)) continue;
    const start = new Date(e.startDate as string).getTime();
    if (Number.isNaN(start) || start < now.getTime() || start > limit) continue;
    const end = e.endDate ? new Date(e.endDate as string).getTime() : NaN;
    const id = String(e.id ?? e._id ?? e.title);
    const place = typeof e.location === "string" ? e.location : e.location?.name ?? e.location?.venue;
    out.push({
      dedupeKey: `event:${id}`,
      level: eventLevel(e),
      category: "events",
      type: "upcoming_event",
      title: e.title,
      message: `${whenText(iso(start))}${place ? ` · ${place}` : ""}${e.organization?.name ? ` · ${e.organization.name}` : ""}`,
      link: "/events",
      eventAt: iso(start),
      expiresAt: iso(Number.isNaN(end) ? start + DAY : Math.max(end, start) + 2 * HOUR),
    });
  }
  return out;
}

// ── Announcements ─────────────────────────────────────────────────────────────

export interface AnnouncementLike {
  announcementId: string; level: "global" | "association" | "club"; scopeId?: string; title: string; body: string;
  link?: string | null; status?: string; publishAt: string; expiresAt?: string | null; pinned?: boolean;
  targeting?: { teamIds?: string[]; includeGuardians?: boolean; maxAge?: number | null; roles?: string[]; unfinancialOnly?: boolean };
}

/** Published, not yet expired, and already due (scheduled ones wait). Announcements stay visible for 14 days unless they set an end. */
export function announcementCandidates(rows: AnnouncementLike[], now: Date, keepDays = 14, who?: { me: Subject; kids: Subject[] }): Candidate[] {
  const out: Candidate[] = [];
  for (const a of rows) {
    if (a.status && a.status !== "published") continue;
    if (isTargeted(a.targeting) && !(who && reaches(a.targeting, who.me, who.kids, now))) continue;
    const at = Date.parse(a.publishAt);
    if (Number.isNaN(at) || at > now.getTime()) continue;
    const end = a.expiresAt ? Date.parse(a.expiresAt) : at + keepDays * DAY;
    if (Number.isNaN(end) || end <= now.getTime()) continue;
    out.push({
      dedupeKey: `announcement:${a.announcementId}`,
      level: a.level,
      category: "announcements",
      type: "announcement",
      title: a.title,
      message: a.body.length > 160 ? `${a.body.slice(0, 157)}…` : a.body,
      link: a.link || "/admin/notifications",
      eventAt: iso(at),
      expiresAt: iso(end),
      ...(a.level === "club" && a.scopeId ? { clubId: a.scopeId } : {}),
    });
  }
  return out;
}

// ── Waiting on you ────────────────────────────────────────────────────────────

export interface WaitingOnMe {
  invites: { appointmentId: string; roleName: string; sentByName?: string }[];
  guardianAppointments: { appointmentId: string; memberName?: string; roleName: string }[];
  guardianRequests: { requestId: string; memberName?: string; requestedRole: string }[];
}

export function approvalCandidates(w: WaitingOnMe, now: Date): Candidate[] {
  const at = now.toISOString();
  const exp = iso(now.getTime() + 30 * DAY);
  const base = { level: "personal" as const, category: "approvals" as const, eventAt: at, expiresAt: exp };
  return [
    ...w.invites.map((i) => ({ ...base, dedupeKey: `invite:${i.appointmentId}`, type: "role_invitation", title: `Invitation: ${i.roleName}`, message: `${i.sentByName ? `From ${i.sentByName}. ` : ""}Accept or decline it.`, link: "/admin/my-appointments" })),
    ...w.guardianAppointments.map((i) => ({ ...base, dedupeKey: `guardian-appt:${i.appointmentId}`, type: "guardian_approval", title: `${i.memberName || "Your child"} was invited to ${i.roleName}`, message: "Your approval as parent/guardian is needed.", link: "/admin/guardian-approvals" })),
    ...w.guardianRequests.map((r) => ({ ...base, dedupeKey: `guardian-req:${r.requestId}`, type: "guardian_approval", title: `${r.memberName || "Your child"} asked for ${r.requestedRole}`, message: "Your approval as parent/guardian is needed.", link: "/admin/guardian-approvals" })),
  ];
}

// ── Officiating duties ────────────────────────────────────────────────────────

export interface DutyLike {
  fixtureId: string; scheduledStart: string | null; venueName?: string | null; round?: number;
  /** "umpire", "technical official", "scorer"... */
  role: string; allocationStatus?: string; isStandby?: boolean; fixtureStatus?: string; dateAllocated?: string | null;
}

const roleText = (r: string) => { const t = r.replace(/[_-]+/g, " ").trim().toLowerCase() || "official"; return t === "umpire" ? "umpire" : t; };

/**
 * A notice when someone is allocated and hasn't replied (so it can be accepted or declined), and a reminder in the
 * three days before a match they've accepted. Declined, standby, cancelled and finished matches say nothing.
 */
export function dutyCandidates(duties: DutyLike[], now: Date, remindWithinHours = 72): Candidate[] {
  const out: Candidate[] = [];
  for (const d of duties) {
    if (!d.scheduledStart || d.isStandby || d.allocationStatus === "declined") continue;
    if (d.fixtureStatus && (d.fixtureStatus === "cancelled" || d.fixtureStatus === "completed")) continue;
    const t = Date.parse(d.scheduledStart);
    if (Number.isNaN(t) || t < now.getTime()) continue;
    const where = `${d.venueName ? ` at ${d.venueName}` : ""}${d.round ? ` · Round ${d.round}` : ""}`;
    const role = roleText(d.role);
    const base = { level: "association" as const, category: "officiating" as const, link: "/admin/my-duties", eventAt: d.scheduledStart, expiresAt: iso(t + 6 * HOUR) };
    if (d.allocationStatus === "accepted") {
      if (t - now.getTime() > remindWithinHours * HOUR) continue;
      out.push({ ...base, dedupeKey: `duty-reminder:${d.fixtureId}:${role}`, type: "duty_reminder", title: `Upcoming match: ${role}`, message: `${whenText(d.scheduledStart)}${where}` });
    } else {
      const deadline = acceptDeadline(d.scheduledStart, d.dateAllocated);
      if (deadline && now.getTime() > deadline.getTime()) continue; // the reply window has closed; the coordinator has been told
      const soon = t - now.getTime() <= remindWithinHours * HOUR;
      out.push({ ...base, dedupeKey: `duty-offer:${d.fixtureId}:${role}`, type: "duty_offer", title: `You have been allocated as ${role}${soon ? ": reply needed" : ""}`, message: `${whenText(d.scheduledStart)}${where}. Accept or decline${deadline ? ` by ${whenText(deadline.toISOString())}` : ""}.` });
    }
  }
  return out;
}

/** What an association still owes a tournament: teams not nominated, and teams short of players once the list is due. */
export interface TournamentComplianceLike { tournamentId: string; title: string; startDate: string; short: number; required: number; teamsShort: { teamName: string; needed: number }[]; playersRequired: number; playersDueBy: string; playersOverdue: boolean }

const startOf = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
const teamList = (t: { teamName: string; needed: number }[]) => t.slice(0, 3).map((x) => `${x.teamName} (needs ${x.needed} more)`).join(", ") + (t.length > 3 ? ` and ${t.length - 3} more` : "");

export function tournamentComplianceCandidates(rows: TournamentComplianceLike[], now: Date): Candidate[] {
  const out: Candidate[] = [];
  for (const r of rows) {
    const start = startOf(r.startDate);
    if (Number.isNaN(start) || start < now.getTime() - DAY) continue;
    const base = { level: "association" as const, category: "nominations" as const, link: "/admin/team-tournaments", eventAt: iso(start), expiresAt: iso(start + DAY) };
    if (r.short > 0) out.push({ ...base, dedupeKey: `tourn-teams:${r.tournamentId}`, type: "tournament_teams_needed", title: `${r.title}: nominate your ${r.short === 1 ? "team" : "teams"}`, message: `Your association needs to nominate ${r.required} ${r.required === 1 ? "team" : "teams"}; ${r.short} still to go. Players can be added later.` });
    if (r.teamsShort.length > 0 && r.playersOverdue) out.push({ ...base, dedupeKey: `tourn-players:${r.tournamentId}`, type: "tournament_players_needed", title: `${r.title}: ${r.teamsShort.length === 1 ? "a team is" : `${r.teamsShort.length} teams are`} short of players`, message: `${teamList(r.teamsShort)}. A full squad of ${r.playersRequired} is needed to take the field; the list was due ${r.playersDueBy}. Changes now need a reason.` });
  }
  return out;
}

/** The team's own club: a team short of the full squad once the list is due. */
export interface TeamSquadLike { entryId: string; teamName: string; tournamentTitle: string; startDate: string; players: number; needed: number; playersRequired: number; playersDueBy: string; playersOverdue: boolean }

export function teamSquadCandidates(rows: TeamSquadLike[], now: Date): Candidate[] {
  const out: Candidate[] = [];
  for (const r of rows) {
    const start = startOf(r.startDate);
    if (!r.playersOverdue || Number.isNaN(start) || start < now.getTime() - DAY) continue;
    out.push({ level: "club", category: "nominations", link: "/admin/team-tournaments", eventAt: iso(start), expiresAt: iso(start + DAY), dedupeKey: `tourn-squad:${r.entryId}`, type: "team_squad_needed", title: `${r.teamName} needs ${r.needed} more ${r.needed === 1 ? "player" : "players"}`, message: `${r.tournamentTitle}: ${r.players} of ${r.playersRequired} named. The full squad is needed to take the field; the list was due ${r.playersDueBy}. Changes now need a reason.` });
  }
  return out;
}

/** A notice for an association's finance people (a fine, for example). It stays for 30 days. */
export interface AssociationNoticeLike { noticeId: string; title: string; message: string; link: string; createdAt: string }

export function associationNoticeCandidates(rows: AssociationNoticeLike[], now: Date): Candidate[] {
  const out: Candidate[] = [];
  for (const r of rows) {
    const at = Date.parse(r.createdAt);
    if (Number.isNaN(at) || now.getTime() - at > 30 * DAY) continue;
    out.push({ level: "association", category: "fees", link: r.link, eventAt: r.createdAt, expiresAt: iso(at + 30 * DAY), dedupeKey: `assoc-notice:${r.noticeId}`, type: "association_notice", title: r.title, message: r.message });
  }
  return out;
}

/** A competition-wide technical appointment waiting for a reply (the appointment clears once accepted or declined). */
export interface TechApptLike { appointmentId: string; competitionName: string; roleLabel: string; status: string; dateAllocated?: string | null }

export function technicalAppointmentCandidates(appts: TechApptLike[], now: Date): Candidate[] {
  const out: Candidate[] = [];
  for (const a of appts) {
    if (a.status !== "assigned") continue;
    const at = a.dateAllocated ? Date.parse(a.dateAllocated) : now.getTime();
    const from = Number.isNaN(at) ? now.getTime() : at;
    out.push({ level: "association", category: "officiating", link: "/admin/my-duties", eventAt: new Date(from).toISOString(), expiresAt: new Date(from + 30 * 24 * HOUR).toISOString(), dedupeKey: `tech-appt:${a.appointmentId}`, type: "technical_appointment", title: `You have been appointed as ${a.roleLabel}`, message: `${a.competitionName}. Accept or decline on your duties page.` });
  }
  return out;
}

// ── Officials needed (for the people who allocate them) ──────────────────────

export interface AllocatorAlertLike {
  fixtureId: string; seasonCompetitionId: string; associationId: string; round?: number; scheduledStart: string | null;
  open: number; declined: string[]; lapsed: string[]; keen: string[];
}

const nameList = (names: string[]) => (names.length <= 2 ? names.join(" and ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`);

/**
 * One alert per match that has lost an official or has volunteers and still needs someone: who declined, who did not
 * reply by the deadline, and who has said they can do it. It clears itself once the match is full.
 */
export function allocatorAlertCandidates(rows: AllocatorAlertLike[], now: Date): Candidate[] {
  const out: Candidate[] = [];
  for (const r of rows) {
    if (!r.scheduledStart || r.open <= 0) continue;
    const t = Date.parse(r.scheduledStart);
    if (Number.isNaN(t) || t < now.getTime()) continue;
    const parts = [
      r.declined.length ? `${nameList(r.declined)} declined` : "",
      r.lapsed.length ? `no reply from ${nameList(r.lapsed)} by the deadline` : "",
      r.keen.length ? `${nameList(r.keen)} ${r.keen.length === 1 ? "says" : "say"} they can do it` : "",
    ].filter(Boolean);
    if (!parts.length) continue;
    const needsReplacement = r.declined.length > 0 || r.lapsed.length > 0;
    out.push({
      dedupeKey: `officials-needed:${r.fixtureId}`,
      level: "association", category: "officiating", type: needsReplacement ? "officials_replacement" : "officials_keen",
      title: `${needsReplacement ? "Replacement needed" : "Officials keen"}: ${r.round ? `Round ${r.round}, ` : ""}${whenText(r.scheduledStart)}`,
      message: `${parts.join("; ")}. ${r.open} ${r.open === 1 ? "spot" : "spots"} open.`,
      link: `/admin/associations/${encodeURIComponent(r.associationId)}/competition-panel/${encodeURIComponent(r.seasonCompetitionId)}`,
      eventAt: r.scheduledStart, expiresAt: iso(t + 6 * HOUR),
    });
  }
  return out;
}
