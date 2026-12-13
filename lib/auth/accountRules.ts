// lib/auth/accountRules.ts
// Who may manage whose login, what states a login can be in, and how logins and members are reconciled.
// Pure (no database): the API routes load the facts and ask these functions for the decision.
//
// Model: a *member* is a person record, a *login* is how that person signs in. A login is either a staff
// login (`users` collection) or a member portal login (`members.auth`). Roles belong to the person; the
// login only proves who they are.

export type AccountKind = "user" | "member";
export type AccountState = "active" | "restricted" | "disabled" | "deleted";
export type AccountAction =
  | "update" | "reset-password" | "restrict" | "unrestrict" | "disable" | "enable" | "delete" | "restore" | "unlink"
  | "unlock" | "sign-out-everywhere" | "reset-two-step";

/** Stored status values (old data used inactive / suspended) → the four states used now. */
export function normaliseAccountState(raw: unknown): AccountState {
  const v = String(raw ?? "active").trim().toLowerCase();
  if (v === "restricted") return "restricted";
  if (v === "deleted" || v === "removed") return "deleted";
  if (v === "disabled" || v === "inactive" || v === "suspended" || v === "locked") return "disabled";
  return "active";
}

/** A login can sign in when it is active or restricted (restricted = read-only). */
export const canSignIn = (s: AccountState) => s === "active" || s === "restricted";

// ── Ranking ──────────────────────────────────────────────────────────────────

const ASSOC_STAFF = ["assoc-committee", "assoc-coach", "assoc-selector", "assoc-registrar", "assoc-competition", "media-marketing"];
const CLUB_ADMIN = "club-admin";

/** Higher = more powerful. Used only to compare two people inside the same organisation. */
export function roleRank(role: string | null | undefined): number {
  const r = String(role ?? "");
  if (r === "super-admin") return 100;
  if (r === "association-admin") return 80;
  if (ASSOC_STAFF.includes(r)) return 60;
  if (r === CLUB_ADMIN) return 50;
  if (["club-committee", "registrar", "coach", "manager", "team-selector", "umpire", "technical-official"].includes(r)) return 30;
  return 10; // volunteer, player, parent, member and anything unknown
}

/** Roles that may manage other people's logins. */
export const ACCOUNT_ADMIN_ROLES = ["super-admin", "association-admin", "club-admin"] as const;
export const isAccountAdmin = (role: string | null | undefined) => (ACCOUNT_ADMIN_ROLES as readonly string[]).includes(String(role ?? ""));

export interface OrgTree {
  /** associationId → parent associationId (null at the top). */
  associationParent: Record<string, string | null>;
  /** clubId → the association it belongs to. */
  clubAssociation: Record<string, string | null>;
}

export interface Org { associationId?: string | null; clubId?: string | null }
export interface Person extends Org { role: string; userId?: string; kind?: AccountKind; id?: string }

/** The association ids from `assocId` up to the top, nearest first. */
export function associationChain(tree: OrgTree, assocId: string | null | undefined): string[] {
  const out: string[] = [];
  let cur = assocId ?? null;
  while (cur && !out.includes(cur)) { out.push(cur); cur = tree.associationParent[cur] ?? null; }
  return out;
}

/** The association a person belongs to: their own, or the one their club belongs to. */
function effectiveAssociation(tree: OrgTree, o: Org): string | null {
  return o.associationId || (o.clubId ? tree.clubAssociation[o.clubId] ?? null : null);
}

/**
 * How `target`'s organisation relates to `actor`'s:
 *  - "same"    – the same club, or the same association
 *  - "below"   – a club or association inside the actor's association
 *  - "outside" – anywhere else (including above)
 */
export function orgRelation(tree: OrgTree, actor: Org, target: Org): "same" | "below" | "outside" {
  if (actor.clubId) {
    return target.clubId === actor.clubId ? "same" : "outside"; // a club never manages beyond itself
  }
  const a = actor.associationId;
  if (!a) return "outside";
  const tAssoc = effectiveAssociation(tree, target);
  if (!tAssoc) return "outside";
  if (!target.clubId && tAssoc === a) return "same";
  if (associationChain(tree, tAssoc).includes(a)) return target.clubId || tAssoc !== a ? "below" : "same";
  return "outside";
}

// ── Who may act on whom ─────────────────────────────────────────────────────

export interface ManageDecision { ok: boolean; reason?: string }

/** `super` is a platform administrator; everyone else is judged by organisation and rank. */
export function canManageAccount(
  tree: OrgTree,
  actor: Person,
  target: Person,
  opts: { lastSuperAdmin?: boolean; lastOrgAdmin?: boolean; action?: AccountAction } = {},
): ManageDecision {
  const action = opts.action;
  if (!isAccountAdmin(actor.role)) return { ok: false, reason: "Only administrators can manage logins." };
  const self = !!actor.userId && !!target.userId && actor.userId === target.userId && actor.kind === target.kind;
  const selfSafe = action === "update" || action === "reset-password" || action === "sign-out-everywhere";
  if (self && !selfSafe) return { ok: false, reason: "You can't do that to your own login." };

  if (target.role === "super-admin") {
    if (actor.role !== "super-admin") return { ok: false, reason: "Only a super admin can manage a super admin." };
    if (opts.lastSuperAdmin && ["disable", "delete", "restrict"].includes(String(action))) {
      return { ok: false, reason: "This is the last active super admin." };
    }
    return { ok: true };
  }
  if (opts.lastOrgAdmin && ["disable", "delete", "restrict"].includes(String(action))) {
    return { ok: false, reason: "This is the only administrator for their organisation. Hand over to someone else first." };
  }
  if (actor.role === "super-admin") return { ok: true };

  const rel = orgRelation(tree, actor, target);
  if (rel === "outside") return { ok: false, reason: "That login is outside your organisation." };
  if (rel === "same" && roleRank(target.role) >= roleRank(actor.role) && !self) {
    return { ok: false, reason: "You can only manage logins below your own level." };
  }
  return { ok: true };
}

/** Roles `actor` may give to someone in `org`: strictly below their own rank (a super admin may give any). */
export function assignableRoles(actorRole: string, all: string[]): string[] {
  if (actorRole === "super-admin") return all;
  const mine = roleRank(actorRole);
  return all.filter((r) => roleRank(r) < mine);
}

export interface ActionSet { update: boolean; resetPassword: boolean; restrict: boolean; disable: boolean; delete: boolean; link: boolean; unlock: boolean; signOut: boolean; resetTwoStep: boolean }

/** The buttons to show for one login (the server re-checks every action). */
export function actionsFor(tree: OrgTree, actor: Person, target: Person & { state: AccountState }, lastSuperAdmin = false): ActionSet {
  const ok = (a: AccountAction) => canManageAccount(tree, actor, target, { action: a, lastSuperAdmin }).ok;
  const live = target.state !== "deleted";
  return {
    update: live && ok("update"),
    resetPassword: live && ok("reset-password"),
    restrict: live && ok("restrict"),
    disable: live && ok("disable"),
    delete: live && ok("delete"),
    link: live && ok("update"),
    unlock: live && ok("unlock"),
    signOut: live && ok("sign-out-everywhere"),
    resetTwoStep: live && ok("reset-two-step"),
  };
}

/** The state an action leads to. */
export function nextState(action: AccountAction, current: AccountState): AccountState {
  switch (action) {
    case "restrict": return "restricted";
    case "unrestrict": return "active";
    case "disable": return "disabled";
    case "enable": return "active";
    case "delete": return "deleted";
    case "restore": return "disabled"; // a restored login stays off until an admin enables it
    default: return current;
  }
}

// ── Reconciling logins with members ─────────────────────────────────────────

type Doc = import("mongodb").Document;
const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
const emailsOfMember = (m: Doc) => [m?.contact?.primaryEmail, m?.contact?.email, m?.auth?.email, m?.personalInfo?.email].map(norm).filter(Boolean);

export function ageOn(dob: unknown, now = new Date()): number | null {
  if (!dob) return null;
  const d = new Date(String(dob));
  if (Number.isNaN(d.getTime())) return null;
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age;
}

const LEFT = /^(inactive|left|resigned|lapsed|expired|archived|deceased|withdrawn|deleted|terminated)$/;
/** True when the member's own status says they are no longer a member. */
export function memberHasLeft(m: Doc): boolean {
  const s = m?.status ?? m?.membership?.status;
  const v = typeof s === "string" ? s : s && typeof s === "object" ? String(s.current ?? s.value ?? s.status ?? "") : "";
  return LEFT.test(v.trim().toLowerCase());
}

export interface ReconcileOptions { juniorLoginAge: number; now?: Date }
export interface MemberRow { memberId: string; objectId: string; name: string; email: string; clubId: string; junior: boolean; left: boolean }
export interface ReconcileReport {
  /** Staff logins that name no member (allowed, listed for information). */
  staffOnly: { userId: string; username: string }[];
  /** Members with no login of any kind – invite when they first need one. */
  membersWithoutLogin: MemberRow[];
  /** Juniors under the login age: a guardian's login acts for them. */
  needGuardian: MemberRow[];
  /** Logins whose email matches several members: a person decides. */
  ambiguous: { userId: string; username: string; candidates: { memberId: string; objectId: string; name: string }[] }[];
  /** Logins that match one member by email but are not linked yet. */
  linkable: { userId: string; username: string; memberObjectId: string; memberId: string; memberName: string }[];
  /** Active logins whose member has left: disable the login, keep the member. */
  leftStillActive: { kind: AccountKind; id: string; username: string; memberId: string; name: string }[];
  /** Members that carry a member login AND are named by a staff login: two logins for one person. */
  twoLogins: { memberId: string; memberObjectId: string; name: string; username: string; userUsername: string }[];
}

export function reconcile(users: Doc[], members: Doc[], opts: ReconcileOptions): ReconcileReport {
  const now = opts.now ?? new Date();
  const mName = (m: Doc) => `${m?.personalInfo?.firstName ?? ""} ${m?.personalInfo?.lastName ?? ""}`.trim();
  const row = (m: Doc): MemberRow => {
    const age = ageOn(m?.personalInfo?.dateOfBirth, now);
    return {
      memberId: String(m.memberId ?? ""), objectId: String(m._id ?? ""), name: mName(m),
      email: emailsOfMember(m)[0] ?? "", clubId: String(m.clubId ?? m.membership?.clubId ?? ""),
      junior: age !== null && age < opts.juniorLoginAge, left: memberHasLeft(m),
    };
  };

  const byEmail = new Map<string, Doc[]>();
  for (const m of members) for (const e of new Set(emailsOfMember(m))) byEmail.set(e, [...(byEmail.get(e) ?? []), m]);
  const byObjectId = new Map(members.map((m) => [String(m._id), m]));
  const byMemberId = new Map(members.map((m) => [String(m.memberId), m]));

  const report: ReconcileReport = { staffOnly: [], membersWithoutLogin: [], needGuardian: [], ambiguous: [], linkable: [], leftStillActive: [], twoLogins: [] };
  const linkedObjectIds = new Set<string>();

  for (const u of users) {
    if (normaliseAccountState(u.status) === "deleted") continue;
    const username = String(u.username ?? "");
    const userId = String(u.userId ?? u._id);
    const linked = u.memberId ? byObjectId.get(String(u.memberId)) ?? byMemberId.get(String(u.memberId)) : undefined;
    if (linked) {
      linkedObjectIds.add(String(linked._id));
      if (memberHasLeft(linked) && canSignIn(normaliseAccountState(u.status))) {
        report.leftStillActive.push({ kind: "user", id: userId, username, memberId: String(linked.memberId ?? ""), name: mName(linked) });
      }
      if (linked.auth?.username && normaliseAccountState(linked.auth?.status) !== "deleted") {
        report.twoLogins.push({ memberId: String(linked.memberId ?? ""), memberObjectId: String(linked._id), name: mName(linked), username: String(linked.auth.username), userUsername: username });
      }
      continue;
    }
    const email = norm(u.email);
    const hits = email ? byEmail.get(email) ?? [] : [];
    if (hits.length === 1) {
      const m = hits[0];
      report.linkable.push({ userId, username, memberObjectId: String(m._id), memberId: String(m.memberId ?? ""), memberName: mName(m) });
    } else if (hits.length > 1) {
      report.ambiguous.push({ userId, username, candidates: hits.map((m) => ({ memberId: String(m.memberId ?? ""), objectId: String(m._id), name: mName(m) })) });
    } else {
      report.staffOnly.push({ userId, username });
    }
  }

  for (const m of members) {
    const hasLogin = !!m.auth?.username && normaliseAccountState(m.auth?.status) !== "deleted";
    if (hasLogin) {
      if (memberHasLeft(m) && canSignIn(normaliseAccountState(m.auth?.status))) {
        report.leftStillActive.push({ kind: "member", id: String(m._id), username: String(m.auth.username), memberId: String(m.memberId ?? ""), name: mName(m) });
      }
      continue;
    }
    if (linkedObjectIds.has(String(m._id))) continue;
    if (memberHasLeft(m)) continue;
    const r = row(m);
    (r.junior ? report.needGuardian : report.membersWithoutLogin).push(r);
  }
  return report;
}

// ── Idle time-out setting ───────────────────────────────────────────────────

export const IDLE_DEFAULT_MINUTES = 30;
export const IDLE_MIN_MINUTES = 1;
export const IDLE_MAX_MINUTES = 240;

export function clampIdleMinutes(v: unknown): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return IDLE_DEFAULT_MINUTES;
  return Math.min(IDLE_MAX_MINUTES, Math.max(IDLE_MIN_MINUTES, n));
}

export const JUNIOR_LOGIN_AGE_DEFAULT = 16;
export function clampJuniorLoginAge(v: unknown): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(18, Math.max(10, n)) : JUNIOR_LOGIN_AGE_DEFAULT;
}

// ── One administrator per organisation ──────────────────────────────────────

export interface OrgRef { kind: "association" | "club"; id: string; name: string; slug?: string }
export interface OrgAdminPlan { org: OrgRef; username: string; role: "association-admin" | "club-admin" }

const slugify = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/**
 * Organisations that have no active administrator get one planned. `existingAdmins` holds the scope ids that
 * already have an active admin login; `takenUsernames` are lower-case names already in use.
 */
export function planOrgAdmins(orgs: OrgRef[], existingAdmins: Set<string>, takenUsernames: Iterable<string>): OrgAdminPlan[] {
  const taken = new Set([...takenUsernames].map((t) => t.toLowerCase()));
  const plans: OrgAdminPlan[] = [];
  for (const org of orgs) {
    const key = `${org.kind}:${org.id}`;
    if (existingAdmins.has(key)) continue;
    const base = `${slugify(org.slug || org.name || org.id) || org.id}-admin`;
    let username = base; let n = 2;
    while (taken.has(username)) username = `${base}-${n++}`;
    taken.add(username);
    plans.push({ org, username, role: org.kind === "association" ? "association-admin" : "club-admin" });
  }
  return plans;
}

/** A session is revoked when its cookie's version differs from the login's stored one (missing counts as 0). */
export const sessionRevoked = (cookieVersion: unknown, storedVersion: unknown) => (Number(cookieVersion) || 0) !== (Number(storedVersion) || 0);
