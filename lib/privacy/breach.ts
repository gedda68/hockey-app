// lib/privacy/breach.ts
// Register of suspected and actual data breaches, with the clocks that matter:
//   - Australia, Notifiable Data Breaches scheme (Privacy Act Part IIIC): if a breach is suspected, assess it within
//     30 days of becoming aware; if it is an eligible data breach (likely to cause serious harm), tell the OAIC and the
//     people affected as soon as practicable.
//   - UK / EU GDPR Art 33-34: tell the supervisory authority within 72 hours of becoming aware unless it is unlikely to
//     put people's rights at risk; tell the people affected without undue delay if the risk is high.
//   - New Zealand and others: notify as soon as practicable (NZ aims for 72 hours).
// A decision that nothing needs to be reported is reviewed by a second administrator before it stands.
// Pure: no database. This is a technical design, not legal advice.

export const KINDS = ["unauthorised_access", "unauthorised_disclosure", "loss", "other"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_LABEL: Record<Kind, string> = { unauthorised_access: "Someone accessed information they shouldn't have", unauthorised_disclosure: "Information was sent or shown to the wrong people", loss: "Information or a device was lost or stolen", other: "Something else" };

export const DATA_TYPES = ["identity", "contact", "health", "financial", "children", "credentials", "safeguarding"] as const;
export type DataType = (typeof DATA_TYPES)[number];
/** Kinds of information that raise the likelihood of serious harm. */
export const HIGH_HARM_TYPES: readonly DataType[] = ["health", "financial", "children", "credentials", "safeguarding"];

export const JURISDICTIONS = ["AU", "NZ", "UK", "EU", "OTHER"] as const;
export type Jurisdiction = (typeof JURISDICTIONS)[number];
export const JURISDICTION_LABEL: Record<Jurisdiction, string> = { AU: "Australia", NZ: "New Zealand", UK: "United Kingdom", EU: "European Union", OTHER: "Elsewhere" };

export const STATUSES = ["reported", "assessed_notify", "awaiting_review", "closed_no_notification", "closed"] as const;
export type Status = (typeof STATUSES)[number];
export const isClosed = (s: string) => s === "closed" || s === "closed_no_notification";

export const ASSESS_DAYS = 30;
export const GDPR_HOURS = 72;
export const MIN_TEXT = 20;
export const OFFICERS = ["super-admin", "association-admin"] as const;
export const REPORTERS = ["super-admin", "association-admin", "club-admin", "registrar", "assoc-registrar"] as const;

export type Risk = "none" | "risk" | "high_risk";

export interface Step { action: string; by: string; byName?: string; at: string; note?: string }
export interface Incident {
  incidentId: string; title: string; description: string; kinds: Kind[]; dataTypes: DataType[]; jurisdictions: Jurisdiction[];
  becameAwareAt: string; occurredAt?: string; affectedCount?: number; affectedMemberIds?: string[];
  clubId?: string; associationId?: string; reportedBy: string; reportedByName?: string; containment?: string;
  status: Status;
  assessment?: { seriousHarmLikely: boolean; risk: Risk; reasons: string; by: string; byName?: string; at: string; outcome: "notify" | "no_notification" };
  review?: { decision: "agree" | "disagree"; note: string; by: string; byName?: string; at: string };
  regulator?: { authority: string; at: string; reference?: string; by: string };
  individuals?: { at: string; method: string; count: number; by: string; message?: string };
  lessons?: string; closedAt?: string;
  steps: Step[]; createdAt: string; updatedAt: string;
}

const hours = (iso: string, h: number) => new Date(Date.parse(iso) + h * 3_600_000).toISOString();

export interface Deadline { key: "assess" | "gdpr72" | "regulator" | "individuals"; label: string; dueAt?: string; note?: string; done: boolean }

const euUk = (j: Jurisdiction[]) => j.includes("EU") || j.includes("UK");

/**
 * What has to happen by when, from what is known now. Before an assessment the 72-hour GDPR clock is shown for any
 * UK or EU member, because the clock runs from awareness, not from the assessment.
 */
export function deadlines(i: Pick<Incident, "becameAwareAt" | "jurisdictions" | "assessment" | "regulator" | "individuals">): Deadline[] {
  const out: Deadline[] = [];
  out.push({ key: "assess", label: "Finish assessing whether this is a reportable breach (Australia: 30 days)", dueAt: hours(i.becameAwareAt, ASSESS_DAYS * 24), done: !!i.assessment });
  const gdprApplies = euUk(i.jurisdictions) && i.assessment?.risk !== "none";
  if (gdprApplies) out.push({ key: "gdpr72", label: "Tell the UK / EU data protection authority (72 hours from becoming aware)", dueAt: hours(i.becameAwareAt, GDPR_HOURS), done: !!i.regulator });
  const mustNotify = i.assessment?.outcome === "notify";
  if (mustNotify) {
    if (!gdprApplies) out.push({ key: "regulator", label: "Tell the regulator (OAIC in Australia) as soon as practicable", note: "No fixed date: as soon as practicable after concluding it is an eligible data breach", done: !!i.regulator });
    const peopleDuty = i.assessment?.seriousHarmLikely || i.assessment?.risk === "high_risk";
    if (peopleDuty) out.push({ key: "individuals", label: "Tell the people affected as soon as practicable", note: "Say what happened, what information, and what they should do", done: !!i.individuals });
  }
  return out;
}

export type ClockState = "overdue" | "due_soon" | "on_track" | "done";
export function clockFor(d: Deadline, now = new Date()): { state: ClockState; hours: number | null } {
  if (d.done) return { state: "done", hours: null };
  if (!d.dueAt) return { state: "on_track", hours: null };
  const h = Math.floor((Date.parse(d.dueAt) - now.getTime()) / 3_600_000);
  return { state: h < 0 ? "overdue" : h <= 24 ? "due_soon" : "on_track", hours: h };
}

export interface NewInput { title?: string; description?: string; kinds?: unknown; dataTypes?: unknown; jurisdictions?: unknown; becameAwareAt?: string; occurredAt?: string; affectedCount?: unknown }
export function validateNew(i: NewInput, now = new Date()): string[] {
  const p: string[] = [];
  if (!i.title?.trim()) p.push("Give the incident a short title");
  if ((i.description ?? "").trim().length < MIN_TEXT) p.push(`Describe what happened (at least ${MIN_TEXT} characters)`);
  const kinds = Array.isArray(i.kinds) ? i.kinds : [];
  if (!kinds.length || !kinds.every((k) => (KINDS as readonly string[]).includes(String(k)))) p.push("Choose what kind of incident it is");
  const dt = Array.isArray(i.dataTypes) ? i.dataTypes : [];
  if (dt.some((k) => !(DATA_TYPES as readonly string[]).includes(String(k)))) p.push("Unknown kind of information");
  const j = Array.isArray(i.jurisdictions) ? i.jurisdictions : [];
  if (!j.length || !j.every((k) => (JURISDICTIONS as readonly string[]).includes(String(k)))) p.push("Say where the affected people live");
  const t = i.becameAwareAt ? Date.parse(i.becameAwareAt) : NaN;
  if (!Number.isFinite(t)) p.push("Say when you became aware of it");
  else if (t > now.getTime() + 3_600_000) p.push("The date you became aware can't be in the future");
  if (i.affectedCount !== undefined && i.affectedCount !== null && i.affectedCount !== "" && (!Number.isInteger(Number(i.affectedCount)) || Number(i.affectedCount) < 0)) p.push("The number affected must be a whole number");
  return p;
}

/** A first guess at the risk from what was exposed, to help the person assessing. Never decides anything. */
export function suggestedRisk(i: Pick<Incident, "dataTypes" | "affectedCount" | "kinds">): { risk: Risk; why: string } {
  const high = i.dataTypes.filter((d) => HIGH_HARM_TYPES.includes(d));
  if (high.length) return { risk: "high_risk", why: `It involves ${high.join(", ")} information, which makes serious harm more likely.` };
  if (i.kinds.includes("unauthorised_disclosure") || i.kinds.includes("unauthorised_access")) return { risk: "risk", why: "Information reached people who shouldn't have it. Consider what they could do with it." };
  return { risk: "none", why: "Nothing recorded suggests harm, but check before closing." };
}

export interface Actor { userId: string; name?: string; role: string }
export type Action = "contain" | "assess" | "review" | "record_regulator" | "record_individuals" | "close";
export interface ActionInput {
  note?: string; outcome?: string; seriousHarmLikely?: unknown; risk?: string; reasons?: string; decision?: string;
  authority?: string; at?: string; reference?: string; method?: string; count?: unknown; message?: string; lessons?: string;
}
export type Applied = { ok: true; patch: Partial<Incident>; step: Step } | { ok: false; status: number; error: string };
const bad = (error: string, status = 400): Applied => ({ ok: false, status, error });

/** One step in an incident's life. Pure: returns what to store, or why not. */
export function applyAction(i: Incident, action: Action, a: Actor, input: ActionInput = {}, now = new Date()): Applied {
  if (!(OFFICERS as readonly string[]).includes(a.role)) return bad("Only an association or platform administrator manages a breach", 403);
  const at = now.toISOString();
  const step = (note?: string): Step => ({ action, by: a.userId, ...(a.name ? { byName: a.name } : {}), at, ...(note ? { note: note.slice(0, 500) } : {}) });
  const note = (input.note ?? "").trim();
  if (isClosed(i.status)) return bad("This incident is closed", 409);

  switch (action) {
    case "contain": {
      if (note.length < MIN_TEXT) return bad(`Say what was done to contain it (at least ${MIN_TEXT} characters)`);
      return { ok: true, patch: { containment: note.slice(0, 1500) }, step: step(note) };
    }
    case "assess": {
      if (i.status === "awaiting_review") return bad("Waiting for a second administrator's review", 409);
      if (!["notify", "no_notification"].includes(String(input.outcome))) return bad("Say whether this has to be reported");
      if (!["none", "risk", "high_risk"].includes(String(input.risk))) return bad("Choose the level of risk to people");
      const reasons = (input.reasons ?? "").trim();
      if (reasons.length < MIN_TEXT) return bad(`Explain your reasoning (at least ${MIN_TEXT} characters)`);
      const serious = input.seriousHarmLikely === true;
      if (input.outcome === "no_notification" && (serious || input.risk === "high_risk")) return bad("A breach likely to cause serious harm, or a high risk to people, has to be reported");
      const assessment = { seriousHarmLikely: serious, risk: input.risk as Risk, reasons: reasons.slice(0, 2000), by: a.userId, ...(a.name ? { byName: a.name } : {}), at, outcome: input.outcome as "notify" | "no_notification" };
      return { ok: true, patch: { assessment, status: input.outcome === "notify" ? "assessed_notify" : "awaiting_review" }, step: step(`${input.outcome}: ${reasons}`) };
    }
    case "review": {
      if (i.status !== "awaiting_review" || !i.assessment) return bad("Nothing is waiting for review", 409);
      if (i.assessment.by === a.userId) return bad("A second administrator must review a decision not to report. You made it.", 403);
      if (!["agree", "disagree"].includes(String(input.decision))) return bad("Say whether you agree");
      if (note.length < MIN_TEXT) return bad(`Explain your decision (at least ${MIN_TEXT} characters)`);
      const review = { decision: input.decision as "agree" | "disagree", note: note.slice(0, 1000), by: a.userId, ...(a.name ? { byName: a.name } : {}), at };
      return input.decision === "agree"
        ? { ok: true, patch: { review, status: "closed_no_notification", closedAt: at }, step: step(`agree: ${note}`) }
        : { ok: true, patch: { review, status: "reported" }, step: step(`disagree: ${note}`) };
    }
    case "record_regulator": {
      if (i.assessment?.outcome !== "notify") return bad("Assess it as reportable first", 409);
      if (i.regulator) return bad("The regulator has already been recorded", 409);
      const authority = (input.authority ?? "").trim();
      if (!authority) return bad("Say which authority was told (for example OAIC or ICO)");
      const when = input.at ? Date.parse(input.at) : now.getTime();
      if (!Number.isFinite(when) || when > now.getTime() + 3_600_000) return bad("The date told isn't valid");
      return { ok: true, patch: { regulator: { authority: authority.slice(0, 80), at: new Date(when).toISOString(), ...(input.reference ? { reference: String(input.reference).slice(0, 80) } : {}), by: a.userId } }, step: step(authority) };
    }
    case "record_individuals": {
      if (i.assessment?.outcome !== "notify") return bad("Assess it as reportable first", 409);
      if (i.individuals) return bad("The people affected have already been recorded as told", 409);
      const method = (input.method ?? "").trim();
      const count = Number(input.count);
      if (!method) return bad("Say how the people were told");
      if (!Number.isInteger(count) || count < 0) return bad("Say how many people were told");
      return { ok: true, patch: { individuals: { at, method: method.slice(0, 80), count, by: a.userId, ...(input.message ? { message: String(input.message).slice(0, 2000) } : {}) } }, step: step(`${count} told by ${method}`) };
    }
    case "close": {
      if (i.status !== "assessed_notify" || !i.assessment) return bad("Assess the incident and complete the notifications first", 409);
      const open = deadlines(i).filter((d) => !d.done && d.key !== "assess");
      if (open.length) return bad(`Still to do: ${open.map((d) => d.label).join("; ")}`, 409);
      const lessons = (input.lessons ?? "").trim();
      if (lessons.length < MIN_TEXT) return bad(`Record what will change so it doesn't happen again (at least ${MIN_TEXT} characters)`);
      return { ok: true, patch: { lessons: lessons.slice(0, 2000), status: "closed", closedAt: at }, step: step(lessons) };
    }
  }
  return bad("Unknown action");
}

export const newIncidentId = () => `inc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
