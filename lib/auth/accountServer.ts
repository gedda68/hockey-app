// lib/auth/accountServer.ts
// Database side of account management: the organisation tree, turning stored logins into the people the
// rules reason about, and the one place account actions are carried out and logged.

import { nextHistory } from "@/lib/auth/passwordHistory";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { ObjectId, type Db, type Document } from "mongodb";
import {
  canManageAccount, normaliseAccountState, nextState, type AccountAction, type AccountKind, type AccountState,
  type OrgTree, type Person,
} from "@/lib/auth/accountRules";
import { logAuthEvent, rolesOfUserDoc, type AuthEventActor, type AuthEventType } from "@/lib/auth/authEvents";
import { forgetAccountState } from "@/lib/auth/accountGate";
import { isLastAdmin } from "@/lib/auth/adminHandover";
import { bumpOp } from "@/lib/auth/sessionVersion";
import { attemptKey } from "@/lib/auth/lockout";
import { clearAttempts } from "@/lib/auth/loginAttempts";
import { NextResponse } from "next/server";
import { getFreshSession } from "@/lib/auth/sessionFreshness";
import { isAccountAdmin, associationChain, roleRank } from "@/lib/auth/accountRules";

type Doc = Document;

export async function loadOrgTree(db: Db): Promise<OrgTree> {
  const [assocs, clubs] = await Promise.all([
    db.collection("associations").find({}, { projection: { associationId: 1, id: 1, parentAssociationId: 1 } }).limit(5000).toArray(),
    db.collection("clubs").find({}, { projection: { id: 1, clubId: 1, parentAssociationId: 1, associationId: 1 } }).limit(5000).toArray(),
  ]);
  const associationParent: Record<string, string | null> = {};
  for (const a of assocs) associationParent[String(a.associationId ?? a.id)] = a.parentAssociationId ? String(a.parentAssociationId) : null;
  const clubAssociation: Record<string, string | null> = {};
  for (const c of clubs) {
    const p = c.parentAssociationId ?? c.associationId;
    clubAssociation[String(c.id ?? c.clubId)] = p ? String(p) : null;
  }
  return { associationParent, clubAssociation };
}

export const personOfUser = (u: Doc): Person => ({
  role: String(u.role ?? "member"), associationId: u.associationId ?? null, clubId: u.clubId ?? null, userId: String(u.userId ?? u._id), kind: "user", id: String(u.userId ?? u._id),
});
export const personOfMember = (m: Doc): Person => ({
  role: String(m.auth?.role ?? "member"), associationId: m.associationId ?? null, clubId: m.clubId ?? m.membership?.clubId ?? null,
  userId: String(m._id), kind: "member", id: String(m._id),
});

export interface AccountActor extends AuthEventActor { role: string; userId: string }

/** Signed-in administrator, as the rules see them. */
export const personOfActor = (a: { role: string; userId: string; clubId?: string | null; associationId?: string | null }): Person => ({
  role: a.role, userId: a.userId, kind: "user", id: a.userId, clubId: a.clubId ?? null, associationId: a.associationId ?? null,
});

export async function countActiveSuperAdmins(db: Db): Promise<number> {
  const all = await db.collection("users").find({ role: "super-admin" }, { projection: { status: 1 } }).toArray();
  return all.filter((u) => normaliseAccountState(u.status) === "active").length;
}

/** Backup cover: how many super admins can sign in, and how many of them have 2-step set up. */
export async function superAdminCover(db: Db): Promise<{ active: number; withTwoStep: number }> {
  const all = await db.collection("users").find({ role: "super-admin" }, { projection: { status: 1, twoStep: 1 } }).toArray();
  const active = all.filter((u) => normaliseAccountState(u.status) === "active");
  return { active: active.length, withTwoStep: active.filter((u) => u.twoStep?.enabled).length };
}

/** True when this staff login is the only active administrator of its association or club. */
export async function onlyAdminOfOrg(db: Db, u: Doc): Promise<boolean> {
  if (u.role !== "association-admin" && u.role !== "club-admin") return false;
  const scope = u.role === "club-admin" ? (u.clubId ? { clubId: u.clubId } : null) : (u.associationId ? { associationId: u.associationId, clubId: { $in: [null, undefined] } } : null);
  if (!scope) return false;
  const same = await db.collection("users").find({ role: u.role, ...(u.role === "club-admin" ? scope : { associationId: u.associationId }) }, { projection: { userId: 1, role: 1, status: 1, clubId: 1, associationId: 1 } }).toArray();
  return isLastAdmin(same.map((x) => ({ userId: String(x.userId), role: String(x.role), status: x.status, clubId: x.clubId ?? null, associationId: x.associationId ?? null })), { userId: String(u.userId), role: String(u.role), status: u.status, clubId: u.clubId ?? null, associationId: u.associationId ?? null });
}

export type AccountDoc = { kind: AccountKind; doc: Doc };

export async function findAccount(db: Db, kind: AccountKind, id: string): Promise<AccountDoc | null> {
  if (kind === "user") {
    const d = await db.collection("users").findOne({ userId: id });
    return d ? { kind, doc: d } : null;
  }
  if (!ObjectId.isValid(id)) return null;
  const d = await db.collection("members").findOne({ _id: new ObjectId(id) });
  return d && d.auth?.username ? { kind, doc: d } : null;
}

export const stateOf = (a: AccountDoc): AccountState => normaliseAccountState(a.kind === "user" ? a.doc.status : a.doc.auth?.status);
export const personOf = (a: AccountDoc): Person => (a.kind === "user" ? personOfUser(a.doc) : personOfMember(a.doc));

const nameOf = (a: AccountDoc) =>
  a.kind === "user"
    ? `${a.doc.firstName ?? ""} ${a.doc.lastName ?? ""}`.trim() || String(a.doc.username ?? "")
    : `${a.doc.personalInfo?.firstName ?? ""} ${a.doc.personalInfo?.lastName ?? ""}`.trim();

export const targetActor = (a: AccountDoc): AuthEventActor & { kind: string } => ({
  kind: a.kind,
  userId: a.kind === "user" ? String(a.doc.userId) : undefined,
  memberId: a.kind === "member" ? String(a.doc.memberId ?? "") : a.doc.memberId ? String(a.doc.memberId) : null,
  username: String(a.kind === "user" ? a.doc.username : a.doc.auth?.username ?? ""),
  name: nameOf(a), email: a.kind === "user" ? a.doc.email : a.doc.contact?.primaryEmail ?? a.doc.contact?.email,
  role: String(a.kind === "user" ? a.doc.role ?? "" : a.doc.auth?.role ?? ""),
  roles: a.kind === "user" ? rolesOfUserDoc(a.doc) : undefined,
  clubId: a.doc.clubId ?? a.doc.membership?.clubId ?? null, associationId: a.doc.associationId ?? null,
});

/** A password an administrator can read out once: 14 characters, no look-alikes. */
export function newTempPassword(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(14);
  let out = "";
  for (const b of bytes) out += chars[b % chars.length];
  return out;
}

const EVENT_FOR: Partial<Record<AccountAction, AuthEventType>> = {
  restrict: "account_restrict", unrestrict: "account_unrestrict", disable: "account_disable", enable: "account_enable",
  delete: "account_delete", restore: "account_restore", "reset-password": "password_reset", unlink: "account_unlink", update: "account_update",
  unlock: "account_unlock", "sign-out-everywhere": "sessions_revoked", "reset-two-step": "two_step_reset",
};

export type ActionResult =
  | { ok: true; state: AccountState; tempPassword?: string }
  | { ok: false; status: number; error: string };

/**
 * Carries out one action on a login after the rules have approved it, and logs it.
 * `by` is the signed-in administrator.
 */
export async function performAccountAction(
  db: Db,
  by: AccountActor & { clubId?: string | null; associationId?: string | null },
  kind: AccountKind,
  id: string,
  action: AccountAction,
  opts: { reason?: string; patch?: Record<string, unknown>; meta?: Record<string, unknown> } = {},
): Promise<ActionResult> {
  const account = await findAccount(db, kind, id);
  if (!account) return { ok: false, status: 404, error: "Login not found" };
  const tree = await loadOrgTree(db);
  const lastSuper = account.kind === "user" && account.doc.role === "super-admin" && (await countActiveSuperAdmins(db)) <= 1;
  const lastOrg = account.kind === "user" && (await onlyAdminOfOrg(db, account.doc));
  const decision = canManageAccount(tree, personOfActor(by), personOf(account), { action, lastSuperAdmin: lastSuper, lastOrgAdmin: lastOrg });
  if (!decision.ok) return { ok: false, status: 403, error: decision.reason ?? "Not allowed" };

  const before = stateOf(account);
  const now = new Date();
  const set: Record<string, unknown> = {};
  const prefix = kind === "user" ? "" : "auth.";
  let tempPassword: string | undefined;

  if (action === "reset-password") {
    tempPassword = newTempPassword();
    const hash = await bcrypt.hash(tempPassword, 12);
    set[`${prefix}passwordHistory`] = nextHistory(kind === "user" ? account.doc.passwordHash : account.doc.auth?.passwordHash, kind === "user" ? account.doc.passwordHistory : account.doc.auth?.passwordHistory);
    set[`${prefix}passwordHash`] = hash;
    set[kind === "user" ? "forcePasswordChange" : "auth.forcePasswordChange"] = true;
    set[`${prefix}passwordResetToken`] = null;
    if (kind === "user") { set.loginAttempts = 0; set.lockedUntil = null; }
  } else if (action === "update") {
    for (const [k, v] of Object.entries(opts.patch ?? {})) set[k] = v;
  } else if (action === "unlock" || action === "sign-out-everywhere" || action === "reset-two-step") {
    // no field changes here: unlock clears the failure counters, sign-out raises the session version (below)
  } else if (action !== "unlink") {
    const next = nextState(action, before);
    set[kind === "user" ? "status" : "auth.status"] = next;
    set[`${prefix}statusChangedAt`] = now;
    set[`${prefix}statusChangedBy`] = by.userId;
    if (opts.reason) set[`${prefix}statusReason`] = opts.reason;
    if (action === "delete") { set[`${prefix}deletedAt`] = now; set[`${prefix}deletedBy`] = by.userId; }
    if (action === "restore") { set[`${prefix}deletedAt`] = null; }
  }
  set[kind === "user" ? "updatedAt" : "auth.updatedAt"] = now;
  set[kind === "user" ? "updatedBy" : "auth.updatedBy"] = by.userId;

  const coll = db.collection(kind === "user" ? "users" : "members");
  if (action === "unlink") {
    if (kind !== "user") return { ok: false, status: 400, error: "Only a staff login can be unlinked from a member." };
    await coll.updateOne({ _id: account.doc._id }, { $set: { updatedAt: now, updatedBy: by.userId }, $unset: { memberId: "" } });
  } else {
    // Signing the person out everywhere: a new password, a disable or removal, or an explicit request.
    const revoke = action === "reset-password" || action === "disable" || action === "delete" || action === "sign-out-everywhere" || action === "reset-two-step";
    // Resetting two-step verification (lost phone) removes the secret and backup codes; they set it up again at next sign-in.
    const unsetTwoStep = action === "reset-two-step" ? { $unset: { [kind === "user" ? "twoStep" : "auth.twoStep"]: "" } } : {};
    await coll.updateOne({ _id: account.doc._id }, { $set: set, ...(revoke ? bumpOp(kind) : {}), ...unsetTwoStep });
  }
  if (action === "unlock" || action === "reset-password") {
    await clearAttempts(db, attemptKey({ kind, id: kind === "user" ? String(account.doc.userId) : String(account.doc._id) }, ""));
  }
  forgetAccountState();

  const after = action === "unlink" || action === "unlock" || action === "sign-out-everywhere" || action === "reset-two-step" || action === "reset-password" || action === "update" ? before : nextState(action, before);
  await logAuthEvent(db, EVENT_FOR[action] ?? "account_update", {
    actor: by, target: targetActor(account),
    detail: { action, before, after, ...(opts.reason ? { reason: opts.reason } : {}), ...(opts.meta ?? {}), ...(action === "update" ? { fields: Object.keys(opts.patch ?? {}) } : {}) },
  });
  return { ok: true, state: after, tempPassword };
}

// ── Signed-in administrator ─────────────────────────────────────────────────

export type AdminCtx = { actor: AccountActor & { clubId: string | null; associationId: string | null }; db: Db; tree: OrgTree };

/** The signed-in administrator, or the response to send. */
export async function requireAccountAdmin(db: Db): Promise<AdminCtx | NextResponse> {
  const s = await getFreshSession();
  if (!s) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!isAccountAdmin(s.role)) return NextResponse.json({ error: "Only administrators can manage logins." }, { status: 403 });
  const tree = await loadOrgTree(db);
  return {
    db, tree,
    actor: {
      userId: s.userId, username: s.username, memberId: s.memberId ? String(s.memberId) : null, name: s.name, email: s.email,
      role: s.role, clubId: s.clubId ?? null, associationId: s.associationId ?? null,
    },
  };
}

/** Club ids an administrator's scope covers; null means every club. */
export function clubIdsInScope(tree: OrgTree, actor: { role: string; clubId?: string | null; associationId?: string | null }): Set<string> | null {
  if (actor.role === "super-admin") return null;
  if (actor.clubId) return new Set([actor.clubId]);
  const a = actor.associationId;
  if (!a) return new Set();
  return new Set(Object.entries(tree.clubAssociation).filter(([, assoc]) => associationChain(tree, assoc).includes(a)).map(([c]) => c));
}

/**
 * Guard for the older user-edit routes: the hierarchy rules plus "only roles below your own". Returns the
 * response to send, or null to carry on.
 */
export async function guardUserEdit(
  db: Db,
  current: { userId: string; role: string; clubId?: string | null; associationId?: string | null },
  existing: Doc,
  body: Record<string, unknown>,
): Promise<NextResponse | null> {
  const tree = await loadOrgTree(db);
  const status = body.status === undefined ? undefined : normaliseAccountState(body.status);
  const action: AccountAction = status && status !== "active" ? (status === "restricted" ? "restrict" : status === "deleted" ? "delete" : "disable") : "update";
  const last = existing.role === "super-admin" && (await countActiveSuperAdmins(db)) <= 1;
  const d = canManageAccount(tree, personOfActor(current), personOfUser(existing), { action, lastSuperAdmin: last });
  if (!d.ok) return NextResponse.json({ error: d.reason ?? "Forbidden" }, { status: 403 });
  const newRole = typeof body.role === "string" ? body.role : undefined;
  if (newRole && newRole !== existing.role && current.role !== "super-admin" && roleRank(newRole) >= roleRank(current.role)) {
    return NextResponse.json({ error: "You can only give roles below your own level." }, { status: 403 });
  }
  return null;
}

/** Records a role change and any status change made through the older user-edit routes. */
export async function logUserChange(db: Db, by: AccountActor, before: Doc, after: Doc | null): Promise<void> {
  if (!after) return;
  const target = targetActor({ kind: "user", doc: after });
  if (before.role !== after.role) {
    await logAuthEvent(db, "role_change", { actor: by, target, detail: { from: before.role, to: after.role, rolesBefore: rolesOfUserDoc(before), rolesAfter: rolesOfUserDoc(after) } });
  }
  const b = normaliseAccountState(before.status), a = normaliseAccountState(after.status);
  if (b !== a) {
    const type = a === "restricted" ? "account_restrict" : a === "disabled" ? "account_disable" : a === "deleted" ? "account_delete" : b === "deleted" ? "account_restore" : b === "restricted" ? "account_unrestrict" : "account_enable";
    await logAuthEvent(db, type, { actor: by, target, detail: { before: b, after: a } });
  }
  forgetAccountState();
}
