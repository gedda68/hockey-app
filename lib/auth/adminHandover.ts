// lib/auth/adminHandover.ts
// Handing an association's (or club's) administrator login to someone else without ever leaving it with none.
// The outgoing administrator names a successor; the successor accepts; only then does access switch over, the outgoing
// administrator step down and a checklist of things to hand back (keys, bank signatories, records) start its clock.
// If the outgoing administrator can't be reached, a super admin or the administrator of the association above may force it,
// with a written reason. Pure rules only: the database work is in adminHandoverServer.ts.
import { orgRelation, normaliseAccountState, canSignIn, type OrgTree, type Person } from "@/lib/auth/accountRules";

export type OrgKind = "association" | "club";
export type HandoverStatus = "awaiting_acceptance" | "completed" | "declined" | "cancelled";
export type HandoverAction = "accept" | "decline" | "cancel";

export const CHECKLIST_DAYS = 14;
export const MIN_FORCE_REASON = 20;
const DAY = 86_400_000;

export const adminRoleFor = (kind: OrgKind) => (kind === "association" ? "association-admin" : "club-admin");
/** What the outgoing administrator becomes: still on the committee, no longer able to manage logins. */
export const stepDownRoleFor = (kind: OrgKind) => (kind === "association" ? "assoc-committee" : "club-committee");

export const CHECKLIST_ITEMS: { key: string; label: string }[] = [
  { key: "bank", label: "Bank account signatories updated" },
  { key: "email", label: "Shared email address and website/domain logins handed over" },
  { key: "keys", label: "Keys, equipment and storage access handed over" },
  { key: "records", label: "Records, registers and financial files handed over" },
  { key: "affiliation", label: "Affiliation, insurance and licence contacts updated" },
];

export interface ChecklistItem { key: string; label: string; done: boolean; doneAt?: string; doneBy?: string }
export interface Handover {
  handoverId: string; orgKind: OrgKind; orgId: string; orgName: string; status: HandoverStatus;
  fromUserId: string; fromName: string; toUserId: string; toName: string;
  startedBy: string; startedByName: string; forced: boolean; reason?: string;
  createdAt: string; decidedAt?: string; decidedBy?: string;
  checklist: ChecklistItem[]; checklistDue?: string; checklistDoneAt?: string; overdueNoticeAt?: string;
}

export const newChecklist = (): ChecklistItem[] => CHECKLIST_ITEMS.map((c) => ({ ...c, done: false }));
export const checklistDueOn = (from: Date): string => new Date(from.getTime() + CHECKLIST_DAYS * DAY).toISOString().slice(0, 10);

export interface AdminUser { userId: string; role: string; status?: unknown; associationId?: string | null; clubId?: string | null; memberId?: string | null }

/** Does this login administer that organisation? */
export function administers(u: AdminUser, kind: OrgKind, orgId: string): boolean {
  if (u.role !== adminRoleFor(kind)) return false;
  return kind === "club" ? u.clubId === orgId : u.associationId === orgId && !u.clubId;
}
export const activeAdmins = (users: AdminUser[], kind: OrgKind, orgId: string): AdminUser[] =>
  users.filter((u) => administers(u, kind, orgId) && normaliseAccountState(u.status) === "active");

/** True when this login is the only active administrator its organisation has. */
export function isLastAdmin(users: AdminUser[], target: AdminUser): boolean {
  const kind: OrgKind | null = target.role === "club-admin" ? "club" : target.role === "association-admin" ? "association" : null;
  if (!kind) return false;
  const orgId = kind === "club" ? target.clubId : target.associationId;
  if (!orgId || normaliseAccountState(target.status) !== "active") return false;
  const live = activeAdmins(users, kind, orgId);
  return live.length <= 1 && live.some((u) => u.userId === target.userId);
}

const orgOf = (kind: OrgKind, orgId: string) => (kind === "club" ? { clubId: orgId } : { associationId: orgId });

export interface StartCheck { ok: boolean; forced?: boolean; error?: string }

/**
 * May `actor` start a handover for this organisation, replacing `outgoing`?
 *  - the outgoing administrator may start their own;
 *  - a super admin, or the administrator of an association above the organisation, may force one (with a reason).
 */
export function canStartHandover(
  tree: OrgTree, actor: Person & { userId: string }, kind: OrgKind, orgId: string, outgoing: AdminUser, reason?: string,
): StartCheck {
  if (!administers(outgoing, kind, orgId)) return { ok: false, error: "That person isn't the administrator of this organisation." };
  if (actor.userId === outgoing.userId) return { ok: true, forced: false };
  const above = actor.role === "super-admin" || (actor.role === "association-admin" && orgRelation(tree, actor, orgOf(kind, orgId)) === "below");
  if (!above) return { ok: false, error: "Only the administrator themselves, a super admin or the association above can start a handover." };
  if ((reason ?? "").trim().length < MIN_FORCE_REASON) return { ok: false, error: `Give a reason of at least ${MIN_FORCE_REASON} characters (it is kept in the audit log).` };
  return { ok: true, forced: true };
}

/** Who can take over: an active login of the same organisation, below administrator, with a way to be told. */
export function successorProblem(u: (AdminUser & { email?: string | null }) | null, kind: OrgKind, orgId: string, outgoingUserId: string): string | null {
  if (!u) return "That login wasn't found.";
  if (u.userId === outgoingUserId) return "The successor must be a different person.";
  if (u.role === "super-admin" || administers(u, kind, orgId)) return "That person is already an administrator.";
  const inOrg = kind === "club" ? u.clubId === orgId : u.associationId === orgId && !u.clubId;
  if (!inOrg) return "The successor needs a login in this organisation first.";
  if (!canSignIn(normaliseAccountState(u.status))) return "That login can't sign in at the moment.";
  if (!String(u.email ?? "").trim()) return "That login has no email address to send the request to.";
  return null;
}

export interface Transition { ok: boolean; error?: string; status?: HandoverStatus; switchesAccess?: boolean }

/** What may happen next. Accepting is only for the named successor; cancelling for whoever started it or someone above. */
export function applyHandoverAction(h: Pick<Handover, "status" | "toUserId" | "startedBy">, action: HandoverAction, actor: { userId: string; role: string }, canOverride: boolean): Transition {
  if (h.status !== "awaiting_acceptance") return { ok: false, error: "This handover has already been settled." };
  if (action === "accept") return actor.userId === h.toUserId ? { ok: true, status: "completed", switchesAccess: true } : { ok: false, error: "Only the person being asked can accept." };
  if (action === "decline") return actor.userId === h.toUserId ? { ok: true, status: "declined" } : { ok: false, error: "Only the person being asked can decline." };
  return actor.userId === h.startedBy || canOverride ? { ok: true, status: "cancelled" } : { ok: false, error: "Only whoever started it, or a super admin, can cancel." };
}

export const checklistComplete = (c: ChecklistItem[]) => c.length > 0 && c.every((i) => i.done);
export const checklistOverdue = (h: Pick<Handover, "status" | "checklist" | "checklistDue">, today: string) =>
  h.status === "completed" && !!h.checklistDue && !checklistComplete(h.checklist) && today > h.checklistDue;

export function message(h: Pick<Handover, "orgName" | "fromName" | "toName" | "forced">, event: "asked" | "accepted" | "declined" | "cancelled" | "overdue"): string {
  switch (event) {
    case "asked": return `${h.fromName} has asked you to take over as administrator of ${h.orgName}.`;
    case "accepted": return `${h.toName} is now administrator of ${h.orgName}. ${h.fromName} has stepped down.`;
    case "declined": return `${h.toName} declined to take over as administrator of ${h.orgName}. ${h.fromName} stays as administrator.`;
    case "cancelled": return `The handover of ${h.orgName} from ${h.fromName} to ${h.toName} was cancelled.`;
    case "overdue": return `The handover checklist for ${h.orgName} is overdue. Please finish handing back keys, records and access.`;
  }
}
