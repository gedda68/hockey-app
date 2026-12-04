// lib/meetings/meetings.ts
// AGM and special-meeting rules from the "Club Position Nominations, Vacancies and Meetings Procedure".
// Pure: no database in here. The API routes do the I/O.

/** Role categories whose holders are elected or appointed at a general meeting rather than appointed by the committee. */
export const EXECUTIVE_CATEGORIES = new Set(["Committee", "Governance / Board"]);
export const POSITION_CATEGORIES = new Set(["Committee", "Governance / Board", "Administration", "Executive & Administration"]);
export const POSITION_MESSAGE = "Committee and administration positions are filled at an AGM or special meeting. Call a meeting under Meetings & Elections.";

export type MeetingKind = "agm" | "special";
export type MeetingStatus = "draft" | "noticed" | "held" | "cancelled";
export type MeetingPurpose = "agm" | "casual-vacancy" | "rule-change" | "disciplinary-appeal" | "financial" | "members-concern";

/** Why a special meeting is called, and the notice it needs (days). */
export const PURPOSES: Record<MeetingPurpose, { label: string; noticeDays: number; calledBy: string; elects: boolean }> = {
  agm: { label: "Annual General Meeting", noticeDays: 28, calledBy: "Committee", elects: true },
  "casual-vacancy": { label: "Fill a casual vacancy", noticeDays: 14, calledBy: "Committee", elects: true },
  "rule-change": { label: "Change the constitution or rules", noticeDays: 21, calledBy: "Committee or member requisition", elects: false },
  "disciplinary-appeal": { label: "Disciplinary appeal heard by members", noticeDays: 14, calledBy: "Committee", elects: false },
  financial: { label: "Major financial decision", noticeDays: 14, calledBy: "Committee", elects: false },
  "members-concern": { label: "Members' concern (requisition)", noticeDays: 30, calledBy: "Requisition signed by members", elects: false },
};

export interface MeetingPosition {
  positionId: string;
  roleKey: string;
  title: string;
  seats: number;
  /** Term length in years; 1 = annual. */
  termYears: number;
  /** Executive positions need a nominee aged 18+, and a person may hold only one. */
  executive: boolean;
  /** Casual fills serve only the rest of the vacated term (ISO date). */
  remainderEnds?: string;
  /** Who vacated it and why (casual vacancy fills). */
  vacancyId?: string;
}

const DAY = 86_400_000;
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

/** The dates the procedure sets for an AGM: report 60 days before, notice 28, close 14, check 10, publish 7, records +7. */
export function agmTimeline(meetingAt: string | Date) {
  const at = new Date(meetingAt);
  if (Number.isNaN(at.getTime())) return null;
  return {
    positionsDueReport: addDays(at, -60),
    noticeBy: addDays(at, -28),
    nominationsClose: addDays(at, -14),
    eligibilityCheck: addDays(at, -10),
    publishCandidates: addDays(at, -7),
    meeting: at,
    recordsUpdated: addDays(at, 7),
  };
}

/** Closing date for nominations: 14 days before an AGM, 7 days before a special meeting. */
export function nominationsCloseAt(kind: MeetingKind, meetingAt: string | Date): Date | null {
  const at = new Date(meetingAt);
  if (Number.isNaN(at.getTime())) return null;
  return addDays(at, kind === "agm" ? -14 : -7);
}

export type MeetingPhase = "draft" | "notice-due" | "nominations-open" | "nominations-closed" | "meeting-today" | "held" | "cancelled";

export function meetingPhase(m: { status: MeetingStatus; kind: MeetingKind; meetingAt: string; nominationsCloseAt?: string }, now = new Date()): MeetingPhase {
  if (m.status === "cancelled") return "cancelled";
  if (m.status === "held") return "held";
  if (m.status === "draft") return "draft";
  const at = new Date(m.meetingAt);
  const close = new Date(m.nominationsCloseAt ?? nominationsCloseAt(m.kind, m.meetingAt) ?? at);
  if (now >= at && now < addDays(at, 1)) return "meeting-today";
  if (now >= addDays(at, 1)) return "held";
  return now <= new Date(close.getTime() + DAY - 1) ? "nominations-open" : "nominations-closed";
}

/** Can the notice go out? Checks the notice period is met. */
export function checkNotice(purpose: MeetingPurpose, meetingAt: string, now = new Date()): { ok: true } | { ok: false; error: string } {
  const at = new Date(meetingAt);
  if (Number.isNaN(at.getTime())) return { ok: false, error: "Set the meeting date and time first" };
  const need = PURPOSES[purpose].noticeDays;
  const days = Math.floor((at.getTime() - now.getTime()) / DAY);
  if (days < need) return { ok: false, error: `${PURPOSES[purpose].label} needs ${need} days' notice (the constitution may differ); this meeting is ${Math.max(days, 0)} days away. Move the date.` };
  return { ok: true };
}

// ── Eligibility ─────────────────────────────────────────────────────────────

export interface NomineeFacts {
  /** Member exists and has a current financial membership. */
  financial: boolean;
  age: number | null;
  /** members.ineligibleForOffice (set only from a Disciplinary Register entry). */
  ineligibleForOffice?: boolean;
  /** Executive roles they hold now (role keys) that don't end at this meeting. */
  executiveRolesHeld: string[];
}

export type EligibilityCode = "OK" | "NOT_FINANCIAL" | "UNDER_AGE" | "REGISTER" | "ONE_EXECUTIVE";

/**
 * The Returning Officer's check. The nominee is told only "not eligible" and the public never sees why, so the
 * reason code stays on the confidential nomination record (and never leaves for the register case).
 */
export function checkNominee(f: NomineeFacts, pos: Pick<MeetingPosition, "executive" | "roleKey">, opts: { standingDown?: string[] } = {}): { eligible: boolean; code: EligibilityCode } {
  if (f.ineligibleForOffice) return { eligible: false, code: "REGISTER" };
  if (!f.financial) return { eligible: false, code: "NOT_FINANCIAL" };
  if (pos.executive && (f.age === null || f.age < 18)) return { eligible: false, code: "UNDER_AGE" };
  if (pos.executive) {
    const keep = f.executiveRolesHeld.filter((k) => k !== pos.roleKey && !(opts.standingDown ?? []).includes(k));
    if (keep.length > 0) return { eligible: false, code: "ONE_EXECUTIVE" };
  }
  return { eligible: true, code: "OK" };
}

/** What a nominee or the public may be told. Never the reason. */
export const NOT_ELIGIBLE_MESSAGE = "Not eligible";

export const CONSENT_STATES = ["pending", "given", "declined"] as const;
export type Consent = (typeof CONSENT_STATES)[number];

export interface NominationFormInput {
  nomineeId: string;
  nominatorId: string;
  seconderId: string;
  route: "notified" | "floor";
}

/** Nominator and seconder must be different people, and neither is the nominee (a person can't propose themselves). */
export function checkPeople(i: NominationFormInput): string | null {
  if (!i.nomineeId || !i.nominatorId || !i.seconderId) return "A nomination needs a nominee, a nominator and a seconder";
  if (i.nominatorId === i.seconderId) return "The nominator and seconder must be different people";
  if (i.nomineeId === i.nominatorId || i.nomineeId === i.seconderId) return "A nominee can't nominate or second themselves";
  return null;
}

// ── Results and terms ───────────────────────────────────────────────────────

export type ElectionMethod = "unopposed" | "ballot" | "floor" | "vacant";

/** How a position will be decided from its valid, consenting nominees. */
export function methodFor(validNominees: number): ElectionMethod {
  if (validNominees === 0) return "floor";
  if (validNominees === 1) return "unopposed";
  return "ballot";
}

/** Term positions are elected first, then annual ones, so unsuccessful term candidates can stand for an annual role. */
export function electionOrder<T extends Pick<MeetingPosition, "termYears" | "title">>(positions: T[]): T[] {
  return [...positions].sort((a, b) => (b.termYears > 1 ? 1 : 0) - (a.termYears > 1 ? 1 : 0) || a.title.localeCompare(b.title));
}

/**
 * Term end: from the close of this meeting to the close of the AGM in the final year (a year per term year),
 * or the end of the vacated term for a casual fill. Returned as YYYY-MM-DD.
 */
export function termEnd(meetingAt: string | Date, pos: Pick<MeetingPosition, "termYears" | "remainderEnds">): string {
  if (pos.remainderEnds) return String(pos.remainderEnds).slice(0, 10);
  const d = new Date(meetingAt);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCFullYear(d.getUTCFullYear() + Math.max(1, Math.round(pos.termYears || 1)));
  return d.toISOString().slice(0, 10);
}

/** Positions due at an AGM: every annual position, plus term positions whose term ends at this AGM. */
export function positionsDue<T extends { termYears: number; scheduledEnd?: string | null }>(positions: T[], agmAt: string | Date): T[] {
  const at = new Date(agmAt).getTime();
  return positions.filter((p) => p.termYears <= 1 || (p.scheduledEnd ? new Date(p.scheduledEnd).getTime() <= at + DAY : true));
}

// ── Vacancies ───────────────────────────────────────────────────────────────

export const VACANCY_REASONS = {
  WORK: { label: "Work commitments", minutes: "Resigned — work commitments", future: "Eligible" },
  FAMILY: { label: "Family or personal reasons", minutes: "Resigned — personal reasons", future: "Eligible" },
  HEALTH: { label: "Health", minutes: "Resigned — personal reasons", future: "Eligible" },
  CLUB: { label: "Changed club", minutes: "Resigned — left the club", future: "Eligible if they rejoin" },
  MOVED: { label: "Moved city or region", minutes: "Resigned — relocated", future: "Eligible if they rejoin" },
  MEMBERSHIP: { label: "Membership lapsed", minutes: "Ceased — no longer a member", future: "Eligible if they rejoin" },
  DECEASED: { label: "Deceased", minutes: "Vacated", future: "n/a" },
  OTHER: { label: "Other (short note required)", minutes: "Resigned", future: "Eligible" },
  DISCIPLINARY: { label: "Removed after a disciplinary finding", minutes: "Vacated — removed under the constitution", future: "Permanently ineligible" },
} as const;
export type VacancyReason = keyof typeof VACANCY_REASONS;

// ── Calendar and pop-up ─────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");
const gStamp = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;

/** A "add to Google Calendar" link for the meeting (the .ics download covers Apple and Outlook). */
export function googleCalendarUrl(m: { title: string; meetingAt: string; durationMinutes?: number; location?: string; description?: string }): string {
  const start = new Date(m.meetingAt);
  const end = new Date(start.getTime() + (m.durationMinutes ?? 120) * 60_000);
  const q = new URLSearchParams({ action: "TEMPLATE", text: m.title, dates: `${gStamp(start)}/${gStamp(end)}`, details: m.description ?? "", location: m.location ?? "" });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** Should the club-wide pop-up show this meeting now? From when the notice is sent until the meeting is over. */
export function showsPopup(m: { status: MeetingStatus; kind: MeetingKind; meetingAt: string; nominationsCloseAt?: string }, now = new Date()): boolean {
  const p = meetingPhase(m, now);
  return p === "nominations-open" || p === "nominations-closed" || p === "meeting-today";
}
