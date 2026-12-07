// lib/auth/authEvents.ts
// Append-only record of sign-ins, sign-outs, role changes and account actions, kept in the `auth_events`
// collection so it can be reported on later. Each entry names the person, their roles and where they were.
// Logging must never break the action being logged, so failures are swallowed.

import type { Db, Document } from "mongodb";
import { randomBytes } from "node:crypto";

export type AuthEventType =
  | "login" | "login_failed" | "login_blocked" | "logout" | "idle_logout"
  | "persona_switch" | "role_change" | "password_reset" | "password_changed" | "password_reset_requested"
  | "account_locked" | "account_unlock" | "sessions_revoked"
  | "account_update" | "account_restrict" | "account_unrestrict" | "account_disable" | "account_enable"
  | "account_delete" | "account_restore" | "account_link" | "account_unlink" | "account_invite" | "account_create"
  | "two_step_enabled" | "two_step_disabled" | "two_step_reset" | "backup_codes_regenerated"
  | "settings_change";

export interface AuthEventActor {
  userId?: string; username?: string; memberId?: string | null; name?: string; email?: string;
  role?: string; roles?: string[]; clubId?: string | null; associationId?: string | null;
}

export interface AuthEvent {
  eventId: string; at: Date; type: AuthEventType;
  actor: AuthEventActor;
  /** For actions done to someone else. */
  target?: AuthEventActor & { kind?: string };
  ip?: string; userAgent?: string; host?: string; country?: string; city?: string;
  detail?: Record<string, unknown>;
}

/** Roles worth recording from a session-like object (primary role plus scoped roles, "role@scope"). */
export function rolesOf(s: { role?: string; scopedRoles?: { role: string; scopeType?: string; scopeId?: string }[] } | null | undefined): string[] {
  if (!s) return [];
  const out = new Set<string>();
  if (s.role) out.add(s.role);
  for (const r of s.scopedRoles ?? []) out.add(r.scopeId ? `${r.role}@${r.scopeId}` : r.role);
  return [...out];
}

export function requestMeta(request: { headers: { get(n: string): string | null } } | null | undefined) {
  if (!request) return {};
  const fwd = request.headers.get("x-forwarded-for") ?? "";
  return {
    ip: (fwd.split(",")[0] || request.headers.get("x-real-ip") || "").trim() || undefined,
    userAgent: (request.headers.get("user-agent") ?? "").slice(0, 200) || undefined,
    host: request.headers.get("host") ?? undefined,
    // Approximate place, from the hosting platform's headers (absent in local development).
    country: request.headers.get("x-vercel-ip-country") ?? undefined,
    city: request.headers.get("x-vercel-ip-city") ?? undefined,
  };
}

export function buildAuthEvent(type: AuthEventType, e: Omit<AuthEvent, "eventId" | "at" | "type">, at = new Date()): AuthEvent {
  return { eventId: `ae-${at.getTime()}-${randomBytes(4).toString("hex")}`, at, type, ...e };
}

export async function logAuthEvent(db: Db, type: AuthEventType, e: Omit<AuthEvent, "eventId" | "at" | "type">): Promise<void> {
  try {
    await db.collection("auth_events").insertOne(buildAuthEvent(type, e));
  } catch (err) {
    console.error("auth event log failed:", err);
  }
}

/** Who a session belongs to, in the shape the event log stores. */
export function actorFromSession(s: {
  userId?: string; username?: string; memberId?: string | null; name?: string; email?: string; role?: string;
  scopedRoles?: { role: string; scopeType?: string; scopeId?: string }[]; clubId?: string | null; associationId?: string | null;
}): AuthEventActor {
  return {
    userId: s.userId, username: s.username, memberId: s.memberId ? String(s.memberId) : null, name: s.name, email: s.email,
    role: s.role, roles: rolesOf(s), clubId: s.clubId ?? null, associationId: s.associationId ?? null,
  };
}

/** Role assignments held on a staff login, as "role@scope" strings. */
export function rolesOfUserDoc(u: Document): string[] {
  const out = new Set<string>();
  if (u.role) out.add(String(u.role));
  for (const r of Array.isArray(u.roles) ? (u.roles as { role: string; scopeId?: string; active?: boolean }[]) : []) {
    if (r && r.active !== false) out.add(r.scopeId ? `${r.role}@${r.scopeId}` : r.role);
  }
  return [...out];
}
