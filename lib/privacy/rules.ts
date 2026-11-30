// lib/privacy/rules.ts
// Privacy requests from members: a copy of their data, a correction, erasure, restriction, or an objection
// (including withdrawing consent to marketing). Pure: no database.
//
// The timings and rights follow the strictest common ground of:
//   - Australia: Privacy Act 1988, APP 12 (access) and APP 13 (correction) - respond within 30 days;
//     APP 11.2 (destroy or de-identify what is no longer needed); APP 7 (direct marketing opt-out);
//   - EU / UK GDPR: Articles 15-21 - one month, extendable for complex requests; erasure subject to the
//     legal-obligation and legal-claims exceptions; an absolute right to object to direct marketing;
//   - similar rights elsewhere (NZ Privacy Act 2020, Canada PIPEDA, California CCPA/CPRA).
// So: 30 days to answer, no fee, identity checked, a stated ground when a request is refused, and the
// person told how to complain. This is a technical design, not legal advice.

export const TYPES = ["access", "correction", "erasure", "restriction", "objection"] as const;
export type RequestType = (typeof TYPES)[number];

export const TYPE_LABEL: Record<RequestType, string> = {
  access: "A copy of my information",
  correction: "Correct my information",
  erasure: "Delete my information",
  restriction: "Pause how my information is used",
  objection: "Stop marketing / withdraw consent",
};

export const TYPE_HELP: Record<RequestType, string> = {
  access: "Everything we hold about you, in a file you can open and reuse (JSON).",
  correction: "Tell us what is wrong or out of date and what it should say.",
  erasure: "We remove or de-identify what we are allowed to. Some records must be kept by law; we will tell you which and why.",
  restriction: "While we deal with a dispute or check accuracy, we stop using your information other than to store it.",
  objection: "Turn off marketing and optional emails, or withdraw a consent you gave. Takes effect straight away.",
};

export const STATUSES = ["received", "in_progress", "awaiting_approval", "completed", "refused", "withdrawn"] as const;
export type Status = (typeof STATUSES)[number];
export const OPEN: readonly Status[] = ["received", "in_progress", "awaiting_approval"];
export const isOpen = (s: string) => (OPEN as readonly string[]).includes(s);

export const CHANNELS = ["portal", "email", "phone", "in_person", "post", "retention"] as const;
export type Channel = (typeof CHANNELS)[number];

export const RELATIONS = ["self", "parent_guardian", "authorised_representative"] as const;
export type Relation = (typeof RELATIONS)[number];

export const IDENTITY_METHODS = ["signed_in", "id_sighted", "known_to_club", "guardian_checked"] as const;
export type IdentityMethod = (typeof IDENTITY_METHODS)[number];

/** People who log and work requests for their own organisation. */
export const HANDLER_ROLES = ["super-admin", "association-admin", "club-admin", "registrar"] as const;
/** Erasure is irreversible, so a second person at association or platform level approves it. */
export const APPROVER_ROLES = ["super-admin", "association-admin"] as const;

/** Years after a membership ends before the record is put forward for anonymising (APP 11.2: no longer needed). */
export const RETENTION_YEARS = 7;
/** Closed request records are kept this long as proof of how requests were handled, then deleted. */
export const REQUEST_RECORD_YEARS = 3;
/** Requests started by the organisation itself (retention review) have no person waiting on them. */
export const ORG_INITIATED_DAYS = 90;
export const RESPONSE_DAYS = 30;
export const EXTENSION_DAYS = 30;
export const DUE_SOON_DAYS = 7;
export const MIN_REASON = 15;
export const MIN_DETAIL = 10;

/** Grounds for refusing all or part of a request. The person is always told which one applies. */
export const GROUNDS = {
  legal_obligation: "We are required by law to keep this (for example tax and financial records).",
  legal_claims: "We need this to establish, exercise or defend legal claims, including a disciplinary or safeguarding matter.",
  safety_integrity: "Keeping this is necessary for the safety of others, including child-safety and conduct records.",
  other_persons_privacy: "Providing this would unreasonably reveal information about another person.",
  unfounded_or_excessive: "The request is manifestly unfounded or excessive (for example, repeated requests for the same copy).",
  identity_not_verified: "We could not confirm that the request comes from the person it is about.",
  exempt_by_law: "A specific exception in privacy law applies.",
} as const;
export type Ground = keyof typeof GROUNDS;

/** Wording that must reach the person whenever a request is refused or only partly met. */
export const COMPLAINT_NOTICE =
  "If you are not satisfied, you can complain to us first. You can also complain to the Office of the Australian Information Commissioner (oaic.gov.au), or, if you are in the UK or EU, to your data protection authority (for example the ICO in the UK).";

export interface Step { action: string; by: string; byName?: string; at: string; note?: string }
export interface Req {
  requestId: string; type: RequestType; status: Status; subjectMemberId: string; subjectName?: string; clubId?: string; associationId?: string;
  requesterRelation: Relation; requesterUserId?: string; requesterName?: string; channel: Channel;
  details?: string; receivedAt: string; dueAt: string; extended?: boolean; extensionReason?: string;
  identityVerified?: boolean; identityMethod?: IdentityMethod;
  preparedBy?: string; plan?: unknown; refusal?: { ground: Ground; reason: string; partial?: boolean };
  steps: Step[]; createdAt: string; updatedAt: string; completedAt?: string; selfService?: boolean;
  /** Restriction requests: when the pause was lifted. */
  liftedAt?: string;
}

const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString();

/** When a request is due: 30 days from receipt, plus one extension of up to 30 days with a reason. */
export function dueAtFor(receivedAt: string, extended = false): string {
  return addDays(receivedAt, RESPONSE_DAYS + (extended ? EXTENSION_DAYS : 0));
}

export type ClockState = "overdue" | "due_soon" | "on_track" | "closed";
export function clock(r: Pick<Req, "status" | "dueAt">, now = new Date()): { state: ClockState; days: number } {
  if (!isOpen(r.status)) return { state: "closed", days: 0 };
  const days = Math.ceil((Date.parse(r.dueAt) - now.getTime()) / 86_400_000);
  return { state: days < 0 ? "overdue" : days <= DUE_SOON_DAYS ? "due_soon" : "on_track", days };
}

export interface NewInput {
  type?: string; subjectMemberId?: string; requesterRelation?: string; channel?: string; details?: string;
}
/** Problems with a new request (empty = fine). */
export function validateNew(i: NewInput): string[] {
  const p: string[] = [];
  if (!TYPES.includes(i.type as RequestType)) p.push("Choose what you are asking for");
  if (!i.subjectMemberId?.trim()) p.push("Say whose information this is about");
  if (!RELATIONS.includes((i.requesterRelation ?? "self") as Relation)) p.push("Say whether you are asking for yourself or for someone else");
  if (i.channel && !CHANNELS.includes(i.channel as Channel)) p.push("Unknown way the request was received");
  const needsDetail = i.type === "correction" || i.type === "restriction";
  const d = (i.details ?? "").trim();
  if (needsDetail && d.length < MIN_DETAIL) p.push(i.type === "correction" ? "Say what is wrong and what it should say" : "Say why you want the use of your information paused");
  if (d.length > 4000) p.push("Keep the details under 4,000 characters");
  return p;
}

/** A request made for someone else (a parent for a child, a representative) must be checked by a person. */
export function needsManualIdentityCheck(relation: Relation): boolean {
  return relation !== "self";
}

export type Action =
  | "verify_identity" | "extend" | "prepare_erasure" | "approve_erasure" | "complete" | "refuse" | "withdraw" | "lift_restriction";

export interface Actor { userId: string; name?: string; role: string; memberId?: string | null }
export interface ActionInput { method?: string; note?: string; reason?: string; ground?: string; partial?: boolean }

export type Applied = { ok: true; patch: Partial<Req>; step: Step; notify?: "extended" | "completed" | "refused" | "withdrawn" | "awaiting" | "lifted"; execute?: "erasure" | "lift" } | { ok: false; status: number; error: string };

const bad = (error: string, status = 400): Applied => ({ ok: false, status, error });
const isHandler = (a: Actor) => (HANDLER_ROLES as readonly string[]).includes(a.role);
const isApprover = (a: Actor) => (APPROVER_ROLES as readonly string[]).includes(a.role);
const isSubject = (a: Actor, r: Req) => !!a.memberId && a.memberId === r.subjectMemberId;

/** One step in a request's life. Pure: returns what to store, or why not. */
export function applyAction(r: Req, action: Action, a: Actor, input: ActionInput = {}, now = new Date()): Applied {
  const at = now.toISOString();
  const step = (note?: string): Step => ({ action, by: a.userId, ...(a.name ? { byName: a.name } : {}), at, ...(note ? { note: note.slice(0, 500) } : {}) });
  const note = (input.note ?? "").trim();
  const reason = (input.reason ?? "").trim();

  // Lifting a restriction happens after the request is done. The person it protects can lift it themselves;
  // an administrator can too, and the person is told first (GDPR Art 18(3)).
  if (action === "lift_restriction") {
    if (r.type !== "restriction" || r.status !== "completed") return bad("Only a completed restriction can be lifted", 409);
    if (r.liftedAt) return bad("This restriction has already been lifted", 409);
    if (!isHandler(a) && !isSubject(a, r)) return bad("Only the person or an administrator can lift this", 403);
    if (isHandler(a) && !isSubject(a, r) && note.length < MIN_DETAIL) return bad("Say why the restriction is being lifted. The person is told.");
    return { ok: true, patch: { liftedAt: at }, step: step(note || "Lifted by the person"), notify: "lifted", execute: "lift" };
  }

  if (action === "withdraw") {
    if (!isOpen(r.status)) return bad("This request is already closed", 409);
    if (!isHandler(a) && r.requesterUserId !== a.userId && !isSubject(a, r)) return bad("Only the person who asked can withdraw it", 403);
    return { ok: true, patch: { status: "withdrawn", completedAt: at }, step: step(note), notify: "withdrawn" };
  }

  if (!isHandler(a)) return bad("Only administrators handle privacy requests", 403);
  if (!isOpen(r.status)) return bad("This request is already closed", 409);

  switch (action) {
    case "verify_identity": {
      if (r.identityVerified) return bad("Identity is already confirmed", 409);
      if (!IDENTITY_METHODS.includes(input.method as IdentityMethod)) return bad("Say how you checked who is asking");
      if (note.length < MIN_DETAIL) return bad("Add a short note of what you checked (without copying ID numbers)");
      if (isSubject(a, r) && r.requesterRelation === "self") return bad("You can't confirm your own identity. Ask another administrator.", 403);
      return { ok: true, patch: { identityVerified: true, identityMethod: input.method as IdentityMethod, status: "in_progress" }, step: step(`${input.method}: ${note}`) };
    }
    case "extend": {
      if (r.extended) return bad("A request can be extended only once", 409);
      if (reason.length < MIN_REASON) return bad(`Give the reason for the extension (at least ${MIN_REASON} characters). The person is told.`);
      if (clock(r, now).state === "overdue") return bad("It is already overdue, so it can't be extended", 409);
      return { ok: true, patch: { extended: true, extensionReason: reason.slice(0, 500), dueAt: dueAtFor(r.receivedAt, true) }, step: step(reason), notify: "extended" };
    }
    case "prepare_erasure": {
      if (r.type !== "erasure") return bad("This is not an erasure request");
      if (!r.identityVerified) return bad("Confirm who is asking first", 409);
      if (r.status === "awaiting_approval") return bad("Already waiting for a second administrator", 409);
      return { ok: true, patch: { status: "awaiting_approval", preparedBy: a.userId }, step: step(note), notify: "awaiting" };
    }
    case "approve_erasure": {
      if (r.type !== "erasure" || r.status !== "awaiting_approval") return bad("Nothing is waiting for approval", 409);
      if (!isApprover(a)) return bad("Erasure must be approved by an association or platform administrator", 403);
      if (r.preparedBy === a.userId) return bad("A second administrator must approve. You prepared this one.", 403);
      if (isSubject(a, r)) return bad("You can't approve erasure of your own information", 403);
      if (r.requesterUserId === a.userId) return bad("You can't approve your own request", 403);
      return { ok: true, patch: { status: "completed", completedAt: at }, step: step(note), notify: "completed", execute: "erasure" };
    }
    case "complete": {
      if (r.type === "erasure") return bad("Erasure is completed by approval");
      if (!r.identityVerified) return bad("Confirm who is asking first", 409);
      if (note.length < MIN_DETAIL) return bad("Say what was done");
      return { ok: true, patch: { status: "completed", completedAt: at }, step: step(note), notify: "completed" };
    }
    case "refuse": {
      if (!(input.ground && input.ground in GROUNDS)) return bad("Choose the ground for refusing");
      if (reason.length < MIN_REASON) return bad(`Explain the decision in plain words (at least ${MIN_REASON} characters). The person receives this.`);
      return { ok: true, patch: { status: "refused", completedAt: at, refusal: { ground: input.ground as Ground, reason: reason.slice(0, 1000), ...(input.partial ? { partial: true } : {}) } }, step: step(`${input.ground}: ${reason}`), notify: "refused" };
    }
  }
  return bad("Unknown action");
}

/** Plain-language message sent to the person when a request changes. */
export function messageFor(kind: NonNullable<Extract<Applied, { ok: true }>["notify"]> | "received", r: Pick<Req, "type" | "dueAt" | "refusal" | "extensionReason">): { title: string; message: string } {
  const what = TYPE_LABEL[r.type].toLowerCase();
  const due = new Date(r.dueAt).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" });
  switch (kind) {
    case "received": return { title: "We have your privacy request", message: `We received your request (${what}). We will reply by ${due}.` };
    case "extended": return { title: "More time needed for your request", message: `Your request (${what}) needs more time: ${r.extensionReason ?? "it is complex"}. We will reply by ${due}.` };
    case "awaiting": return { title: "Your request is being checked", message: `Your request (${what}) is with a second administrator for approval.` };
    case "completed": return { title: "Your privacy request is done", message: `Your request (${what}) has been completed. Open My privacy to see the outcome.` };
    case "refused": return { title: "We could not fully meet your request", message: `${r.refusal ? GROUNDS[r.refusal.ground] + " " : ""}${r.refusal?.reason ?? ""} ${COMPLAINT_NOTICE}`.trim() };
    case "lifted": return { title: "Your information is being used normally again", message: `The pause on how your information is used (${what}) has been lifted. You can ask for it again any time from My privacy.` };
    case "withdrawn": return { title: "Privacy request withdrawn", message: `Your request (${what}) was withdrawn.` };
  }
}
