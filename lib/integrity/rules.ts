// lib/integrity/rules.ts
// Complaints and integrity cases. Lodged by a member, anonymously, or by an administrator on someone's behalf;
// triaged by a case manager; investigated by an uninvolved person; decided by an uninvolved panel with four-eyes;
// an outcome can create a suspension. Child-safety and other serious matters carry mandatory-referral flags that
// must be dealt with before a case closes. Details are visible only to people on the case. Pure: no database.

export const CATEGORIES = [
  { id: "conduct", label: "Conduct or behaviour", flags: [] as Flag[] },
  { id: "child_safety", label: "Child safety or welfare", flags: ["child_safety"] as Flag[] },
  { id: "harassment", label: "Harassment, bullying, discrimination or abuse", flags: [] as Flag[] },
  { id: "match_incident", label: "Match day incident", flags: [] as Flag[] },
  { id: "competition_integrity", label: "Match-fixing, doping or competition integrity", flags: ["sport_integrity"] as Flag[] },
  { id: "official_conduct", label: "Conduct of an official or administrator", flags: [] as Flag[] },
  { id: "financial", label: "Financial or governance concern", flags: [] as Flag[] },
  { id: "other", label: "Something else", flags: [] as Flag[] },
] as const;
export type Category = (typeof CATEGORIES)[number]["id"];
export type Flag = "child_safety" | "police" | "sport_integrity";
export const FLAG_LABELS: Record<Flag, string> = {
  child_safety: "Child protection authority / Working With Children check body",
  police: "Police",
  sport_integrity: "Sport Integrity Australia",
};

export type Level = "club" | "association" | "state";
export const NEXT_LEVEL: Record<Level, Level | null> = { club: "association", association: "state", state: null };
export const MANAGER_ROLE: Record<Level, string[]> = { club: ["club-admin"], association: ["association-admin"], state: ["super-admin"] };

export type Status = "lodged" | "triaged" | "investigating" | "hearing" | "decided" | "closed";
export type TriageOutcome = "dismiss" | "mediate" | "investigate" | "refer_out";
export const MIN_TEXT = 20;

export interface Flagged { kind: Flag; raisedAt: string; raisedBy: string; resolution?: { type: "referred" | "not_required"; to?: string; reference?: string; note?: string; at: string; by: string } }
export interface Decision { outcome: "upheld" | "partly_upheld" | "not_upheld"; reasons: string; sanctions: Sanction[]; proposedBy: string; proposedAt: string; confirmedBy?: string; confirmedAt?: string; suspensionIds?: string[] }
export type Sanction = { kind: "suspension"; appliesTo: string[]; from: string; to?: string } | { kind: "warning" | "education" | "other"; note: string };

export interface Case {
  caseId: string; ref: string; level: Level; clubId?: string; associationId?: string;
  channel: "member" | "anonymous" | "admin"; complainantId?: string | null; lodgedBy?: string;
  category: Category; summary: string; description: string; incidentDate?: string;
  respondentId?: string | null; respondentName?: string;
  status: Status; triage?: { outcome: TriageOutcome; note: string; by: string; at: string };
  managerId?: string; investigatorId?: string; findings?: { text: string; at: string; by: string };
  panel?: string[]; chairId?: string; respondentNotifiedAt?: string; shareComplainantIdentity?: boolean;
  flags: Flagged[]; decision?: Decision; closedNote?: string; timeline: { at: string; by: string; kind: string; note?: string }[];
  createdAt: string; updatedAt: string;
}

export function validateLodge(b: { category?: string; summary?: string; description?: string; incidentDate?: string; respondentId?: string; respondentName?: string }): string[] {
  const p: string[] = [];
  if (!CATEGORIES.some((c) => c.id === b.category)) p.push("Choose what the concern is about");
  if ((b.summary ?? "").trim().length < 8) p.push("Give a short summary");
  if ((b.description ?? "").trim().length < MIN_TEXT) p.push("Describe what happened (at least a couple of sentences)");
  if (b.incidentDate && !Number.isFinite(Date.parse(b.incidentDate))) p.push("The incident date isn't a date");
  return p;
}

/** Mandatory flags a category raises on its own. A manager can add more. */
export const automaticFlags = (c: Category): Flag[] => [...(CATEGORIES.find((x) => x.id === c)?.flags ?? [])];

/** Who is on the case, from this person's point of view. A party is never also a decision maker. */
export type CaseRole = "manager" | "investigator" | "panel" | "complainant" | "respondent";
export function rolesFor(c: Case, actor: { userId: string; memberId?: string | null; role: string; clubId?: string | null; associationId?: string | null }): CaseRole[] {
  const ids = [actor.userId, actor.memberId].filter(Boolean) as string[];
  const me = (x?: string | null) => !!x && ids.includes(x);
  const out: CaseRole[] = [];
  const party = me(c.complainantId) || me(c.respondentId);
  if (!party) {
    const atScope = c.level === "club" ? !!c.clubId && actor.clubId === c.clubId : c.level === "association" ? !!c.associationId && actor.associationId === c.associationId : true;
    if (MANAGER_ROLE[c.level].includes(actor.role) && atScope) out.push("manager");
    if (actor.role === "super-admin" && !out.includes("manager") && c.level === "state") out.push("manager");
    if (me(c.investigatorId)) out.push("investigator");
    if ((c.panel ?? []).some(me)) out.push("panel");
  }
  if (me(c.complainantId)) out.push("complainant");
  if (me(c.respondentId) && c.respondentNotifiedAt) out.push("respondent");
  return out;
}

/** Only these people may open the case. */
export const canOpen = (roles: CaseRole[]) => roles.length > 0;

/** What each person sees. Complainants and respondents get the allegation, status and outcome, never internal notes. */
export function view(c: Case, roles: CaseRole[]) {
  const staff = roles.some((r) => r === "manager" || r === "investigator" || r === "panel");
  const base = { caseId: c.caseId, ref: c.ref, status: c.status, level: c.level, category: c.category, summary: c.summary, createdAt: c.createdAt, updatedAt: c.updatedAt };
  if (staff) return { ...c, roles, anonymous: c.channel === "anonymous" };
  const outcome = c.decision?.confirmedBy ? { outcome: c.decision.outcome, sanctions: c.decision.sanctions.map((s) => (s.kind === "suspension" ? { kind: s.kind, appliesTo: s.appliesTo, from: s.from, to: s.to } : { kind: s.kind })) } : undefined;
  if (roles.includes("respondent")) return { ...base, description: c.description, incidentDate: c.incidentDate, roles, outcome, complainantKnown: !!c.shareComplainantIdentity };
  return { ...base, roles, outcome, triage: c.triage ? { outcome: c.triage.outcome } : undefined };
}

export const TRIAGE_NEXT: Record<TriageOutcome, Status> = { dismiss: "closed", mediate: "triaged", investigate: "triaged", refer_out: "closed" };

export function validateTriage(o: { outcome?: string; note?: string }): string | null {
  if (!["dismiss", "mediate", "investigate", "refer_out"].includes(o.outcome ?? "")) return "Choose what happens next";
  if ((o.note ?? "").trim().length < MIN_TEXT) return "Record why, so the decision can be reviewed";
  return null;
}

/** The investigator must be uninvolved: not a party, not the case manager. */
export function validateInvestigator(c: Case, memberId: string, managerIds: string[]): string | null {
  if ([c.complainantId, c.respondentId].includes(memberId)) return "A party to the case can't investigate it";
  if (managerIds.includes(memberId)) return "The case manager can't also investigate";
  return null;
}

export const MIN_PANEL = 3;
/** A panel of at least three, odd in number, none involved, a chair among them. */
export function validatePanel(c: Case, panel: string[], chairId: string, managerIds: string[]): string | null {
  const unique = [...new Set(panel)];
  if (unique.length !== panel.length) return "A person is on the panel twice";
  if (unique.length < MIN_PANEL) return `A hearing panel needs at least ${MIN_PANEL} people`;
  if (unique.length % 2 === 0) return "Use an odd number of panel members so there can be a majority";
  if (!unique.includes(chairId)) return "The chair must be one of the panel";
  for (const m of unique) {
    if ([c.complainantId, c.respondentId, c.investigatorId].includes(m)) return "Parties and the investigator can't sit on the panel";
    if (managerIds.includes(m)) return "The case manager can't sit on the panel";
  }
  return null;
}

export function validateDecision(d: { outcome?: string; reasons?: string; sanctions?: Sanction[] }): string | null {
  if (!["upheld", "partly_upheld", "not_upheld"].includes(d.outcome ?? "")) return "Choose the outcome";
  if ((d.reasons ?? "").trim().length < 30) return "Write the reasons for the decision (at least 30 characters)";
  if (d.outcome === "not_upheld" && (d.sanctions ?? []).length) return "No sanction can follow a complaint that isn't upheld";
  for (const s of d.sanctions ?? []) {
    if (s.kind === "suspension") {
      if (!s.appliesTo?.length) return "A suspension must say what it covers";
      if (!Number.isFinite(Date.parse(s.from))) return "A suspension needs a start date";
      if (s.to && Date.parse(s.to) < Date.parse(s.from)) return "A suspension can't end before it starts";
    } else if ((s.note ?? "").trim().length < 5) return "Describe the sanction";
  }
  return null;
}

/** Four-eyes: the decision is confirmed by a different panel member from the one who proposed it. */
export function canConfirmDecision(c: Case, actorIds: string[]): string | null {
  if (!c.decision) return "There's no proposed decision";
  if (c.decision.confirmedBy) return "This decision is already confirmed";
  if (actorIds.includes(c.decision.proposedBy)) return "A different panel member must confirm the decision";
  if (!(c.panel ?? []).some((p) => actorIds.includes(p))) return "Only a panel member can confirm the decision";
  return null;
}

export function validateFlagResolution(r: { type?: string; to?: string; reference?: string; note?: string }): string | null {
  if (r.type === "referred") return (r.to ?? "").trim().length < 2 ? "Say who it was referred to" : null;
  if (r.type === "not_required") return (r.note ?? "").trim().length < MIN_TEXT ? "Record why a referral isn't required" : null;
  return "Choose whether it was referred or isn't required";
}

export const unresolvedFlags = (c: Case) => c.flags.filter((f) => !f.resolution);

/** Closing needs every mandatory flag dealt with, and a decision where the case went to a hearing. */
export function canClose(c: Case): string | null {
  const open = unresolvedFlags(c);
  if (open.length) return `Record the referral for: ${open.map((f) => FLAG_LABELS[f.kind]).join("; ")}`;
  if (c.status === "hearing" || (c.status === "investigating" && c.panel?.length)) return "The panel hasn't decided yet";
  if (c.decision && !c.decision.confirmedBy) return "The decision still needs a second panel member to confirm it";
  return null;
}

const ORDER: Status[] = ["lodged", "triaged", "investigating", "hearing", "decided", "closed"];
export const statusIndex = (s: Status) => ORDER.indexOf(s);

export const newRef = (now = new Date(), rand = Math.random()) => `IC-${now.getUTCFullYear()}-${Math.floor(rand * 1e6).toString().padStart(6, "0")}`;
