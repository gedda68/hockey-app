// lib/selection/events.ts
// Selection events: trials, training sessions and camps tied to a nomination window, with attendance for each
// accepted nominee. Attendance is advice to the panel, not a hard gate. Pure: no database.

export const KINDS = ["trial", "training", "camp"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_LABEL: Record<Kind, string> = { trial: "Trial", training: "Training session", camp: "Camp" };

export const ATTENDANCE = ["present", "late", "absent", "excused"] as const;
export type Attendance = (typeof ATTENDANCE)[number];
export const MIN_NOTE = 10;

export type EventStatus = "scheduled" | "cancelled";

export interface Mark { nominationId: string; memberId: string; status: Attendance; note?: string; exemptionId?: string; by: string; at: string }
export interface SelEvent {
  eventId: string; windowId: string; kind: Kind; title: string; startsAt: string; endsAt: string; venue?: string; notes?: string;
  compulsory: boolean; status: EventStatus; attendance: Mark[]; createdBy: string; createdAt: string; updatedAt: string; cancelReason?: string;
}

export interface EventInput { title?: string; kind?: string; startsAt?: string; endsAt?: string; venue?: string; compulsory?: unknown }
export function validateEvent(i: EventInput): string[] {
  const p: string[] = [];
  if (!i.title?.trim()) p.push("Give the session a title");
  if (!(KINDS as readonly string[]).includes(String(i.kind))) p.push("Choose trial, training or camp");
  const s = i.startsAt ? Date.parse(i.startsAt) : NaN, e = i.endsAt ? Date.parse(i.endsAt) : NaN;
  if (!Number.isFinite(s) || !Number.isFinite(e)) p.push("Give a start and end time");
  else if (e <= s) p.push("The end must be after the start");
  else if (e - s > 14 * 86_400_000) p.push("A session can't run longer than 14 days");
  return p;
}

export interface ExemptionLite { memberId: string; from: string; to: string; status: string; covers?: string; exemptionId: string }
const IN_EFFECT = ["approved", "appeal-upheld"];

/** An approved attendance exemption that covers this session for this person, if any. */
export function coveringExemption(ex: ExemptionLite[], memberId: string, startsAt: string, endsAt: string): ExemptionLite | undefined {
  const s = Date.parse(startsAt), e = Date.parse(endsAt);
  return ex.find((x) => x.memberId === memberId && IN_EFFECT.includes(x.status) && (x.covers ?? "attendance") === "attendance" && Date.parse(x.from) <= e && Date.parse(x.to) + 86_399_000 >= s);
}

export interface MarkInput { nominationId?: string; status?: string; note?: string; exemptionId?: string }
/** Why this mark can't be saved; null when it can. Excused needs an approved exemption or a written reason. */
export function markProblem(ev: Pick<SelEvent, "status" | "startsAt">, m: MarkInput, covering: ExemptionLite | undefined, now = new Date()): string | null {
  if (ev.status === "cancelled") return "This session was cancelled";
  if (Date.parse(ev.startsAt) > now.getTime()) return "Attendance can be marked once the session has started";
  if (!m.nominationId) return "Missing nominee";
  if (!(ATTENDANCE as readonly string[]).includes(String(m.status))) return "Choose present, late, absent or excused";
  if (m.status === "excused" && !covering && (m.note ?? "").trim().length < MIN_NOTE) return `Excused needs an approved exemption or a note of at least ${MIN_NOTE} characters`;
  return null;
}

export interface Summary { nominationId: string; held: number; attended: number; late: number; excused: number; missed: number; missedCompulsory: number; unmarked: number; concern: boolean }

/** Per nominee: sessions that have started, what they attended, and compulsory sessions missed without being excused. */
export function summarise(nominationIds: string[], events: SelEvent[], now = new Date()): Summary[] {
  const held = events.filter((e) => e.status !== "cancelled" && Date.parse(e.startsAt) <= now.getTime());
  return nominationIds.map((nominationId) => {
    const s: Summary = { nominationId, held: held.length, attended: 0, late: 0, excused: 0, missed: 0, missedCompulsory: 0, unmarked: 0, concern: false };
    for (const e of held) {
      const m = e.attendance.find((a) => a.nominationId === nominationId);
      if (!m) { s.unmarked++; continue; }
      if (m.status === "present") s.attended++;
      else if (m.status === "late") { s.attended++; s.late++; }
      else if (m.status === "excused") s.excused++;
      else { s.missed++; if (e.compulsory) s.missedCompulsory++; }
    }
    s.concern = s.missedCompulsory > 0;
    return s;
  });
}

export const newEventId = () => `sev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
