// app/api/auth/login/route.ts
// Login endpoint — checks users collection first, then members.

import { NextRequest, NextResponse } from "next/server";
import {
  getDatabase,
  isMongoAuthError,
  isMongoConnectionError,
} from "@/lib/mongodb";
import { verifyPassword } from "@/lib/auth/username";
import bcrypt from "bcryptjs";
import { escapeRegex } from "@/lib/utils/regex";
import {
  createMemberSession,
  createStaffUserSession,
} from "@/lib/auth/createAppSession";
import { createSessionCookieParts, type SessionData } from "@/lib/auth/session";
import { getAuthSettings, type AuthSettings } from "@/lib/auth/authSettings";
import { notifyNewSignIn, recordSignIn } from "@/lib/auth/signInHistory";
import { lifetimeFor } from "@/lib/auth/sessionLifetime";
import { pickTenantOriginForLogin } from "@/lib/auth/postLoginTenant";
import { rateLimitResponse } from "@/lib/rateLimit";
import { activeSessionCookieName } from "@/lib/auth/cookieName";
import { attemptKey, isLocked, lockedMessage, minutesLeft } from "@/lib/auth/lockout";
import { clearAttempts, getAttempts, recordFailure } from "@/lib/auth/loginAttempts";
import { actorFromSession, logAuthEvent, requestMeta, rolesOfUserDoc } from "@/lib/auth/authEvents";

/**
 * When login POST runs on the apex host but the client will redirect to a tenant
 * subdomain (same logic as `pickTenantOriginForLogin` / LoginForm), a host-only
 * cookie on apex is invisible on the tenant host. Return the JWT in the JSON body
 * so the client can hit `/api/auth/consume-session` on the tenant origin (dev + prod).
 */
function shouldReturnSessionJwtForCrossHostLogin(
  request: NextRequest,
  role: string,
  associationPortalOrigin?: string | null,
  clubPortalOrigin?: string | null,
): boolean {
  const tenantOrigin = pickTenantOriginForLogin(
    role,
    clubPortalOrigin ?? undefined,
    associationPortalOrigin ?? undefined,
  );
  if (!tenantOrigin?.trim()) return false;
  try {
    const reqHost = new URL(request.url).hostname;
    const tenantHost = new URL(tenantOrigin).hostname;
    return tenantHost !== reqHost;
  } catch {
    return false;
  }
}

/** The session as it will be issued: how long it lasts, and whether it is a remembered one. */
function withLifetime(sd: SessionData, wantsRemember: boolean, settings: AuthSettings): SessionData {
  const life = lifetimeFor({ wantsRemember, role: sd.role }, settings);
  return { ...sd, remember: life.remember, lifetimeHours: life.hours };
}

// A real bcrypt hash, compared against when no login matches so the response takes as long as a real check.
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hash("not-a-real-password", 12));

export async function POST(request: NextRequest) {
  // ── Rate limiting: 10 attempts / 15 min per IP ────────────────────────────
  const limited = rateLimitResponse(request, "login");
  if (limited) return limited;

  try {
    const body = await request.json();
    const { username, email, password } = body;
    const wantsRemember = body.rememberMe === true;

    const loginIdentifier = (username || email || "").trim();
    const loginRegex = escapeRegex(loginIdentifier);

    if (!loginIdentifier || !password) {
      return NextResponse.json(
        { error: "Username and password are required" },
        { status: 400 },
      );
    }

    const db = await getDatabase();
    const authSettings = await getAuthSettings(db);

    // ── 1. Check users collection (admin / staff accounts) ──────────────────
    const user = await db.collection("users").findOne({
      $or: [
        { username: { $regex: `^${loginRegex}$`, $options: "i" } },
        { email: loginIdentifier.toLowerCase() },
      ],
    });

    // The member login, when there is no staff login to use. (Looked up now so that both kinds share one
    // failure counter and one lock, keyed on the account, or on what was typed when nothing matches.)
    const member =
      user && user.passwordHash
        ? null
        : await db.collection("members").findOne({
            "auth.username": { $regex: `^${loginRegex}$`, $options: "i" },
          });
    const account =
      user && user.passwordHash
        ? { kind: "user" as const, id: String(user.userId || user._id) }
        : member?.auth?.passwordHash
          ? { kind: "member" as const, id: String(member._id) }
          : null;
    const attemptsKey = attemptKey(account, loginIdentifier);

    // ── Locked after too many wrong passwords ───────────────────────────────
    const attempts = await getAttempts(db, attemptsKey);
    if (isLocked(attempts)) {
      const minutes = minutesLeft(attempts);
      await logAuthEvent(db, "login_blocked", { actor: { username: loginIdentifier }, ...requestMeta(request), detail: { reason: "locked", minutes } });
      return NextResponse.json({ error: lockedMessage(minutes), locked: true }, { status: 429 });
    }

    /** One wrong-password answer for every case: unknown name, wrong password, or the one that locks. */
    const wrongPassword = async (actor: { username: string; userId?: string; memberId?: string }) => {
      if (!account) await bcrypt.compare(password, await getDummyHash()); // same time as a real check, so timing doesn't reveal the name
      const r = await recordFailure(db, attemptsKey);
      await logAuthEvent(db, "login_failed", { actor, ...requestMeta(request), detail: { known: !!account } });
      if (r.locked) {
        await logAuthEvent(db, "account_locked", { actor, ...requestMeta(request), detail: { minutes: minutesLeft(r.state), lockCount: r.state.lockCount } });
      }
      return NextResponse.json({ error: "Invalid username or password" }, { status: 401 });
    };

    if (user && user.passwordHash) {
      const isValid = await bcrypt.compare(password, user.passwordHash);
      if (!isValid) {
        return wrongPassword({ username: String(user.username ?? loginIdentifier), userId: user.userId });
      }

      const sessionResult = await createStaffUserSession(db, user);
      if (!sessionResult.ok) {
        await logAuthEvent(db, "login_blocked", { actor: { username: String(user.username ?? ""), userId: user.userId }, ...requestMeta(request), detail: { reason: sessionResult.error } });
        return NextResponse.json(
          { error: sessionResult.error },
          { status: sessionResult.status },
        );
      }

      await clearAttempts(db, attemptsKey);
      const meta = requestMeta(request);
      const where = await recordSignIn(db, { kind: "user", filter: { _id: user._id }, knownRaw: user.knownDevices, accountKey: attemptsKey }, meta);
      await logAuthEvent(db, "login", {
        actor: { ...actorFromSession(sessionResult.sessionData), roles: rolesOfUserDoc(user) },
        ...meta, detail: { account: "staff", device: where.label, place: where.place, newDevice: where.newDevice, newCountry: where.newCountry, remember: wantsRemember },
      });
      if (where.warn) await notifyNewSignIn(user.email, String(user.firstName ?? ""), where);
      const parts = await createSessionCookieParts(withLifetime(sessionResult.sessionData, wantsRemember, authSettings));
      const resBody: Record<string, unknown> = {
        success: true,
        forcePasswordChange: sessionResult.forcePasswordChange,
        clubPortalOrigin: sessionResult.clubPortalOrigin,
        associationPortalOrigin: sessionResult.associationPortalOrigin,
        user: sessionResult.user,
      };
      if (
        shouldReturnSessionJwtForCrossHostLogin(
          request,
          sessionResult.user.role,
          sessionResult.associationPortalOrigin,
          sessionResult.clubPortalOrigin,
        )
      ) {
        resBody.sessionJwt = parts.value;
      }
      const res = NextResponse.json(resBody);
      // Host-only on this origin; cross-host tenants use `sessionJwt` + `/api/auth/consume-session`.
      const { domain: _domain, ...hostOnly } = parts.options;
      void _domain;
      res.cookies.set(activeSessionCookieName(), parts.value, hostOnly);
      return res;
    }

    // ── 2. Member logins (portal / player accounts) ─────────────────────────
    if (member && member.auth?.passwordHash) {
      const isValid = await verifyPassword(password, member.auth.passwordHash);
      if (!isValid) {
        return wrongPassword({ username: String(member.auth?.username ?? loginIdentifier), memberId: String(member.memberId ?? "") });
      }

      const sessionResult = await createMemberSession(db, member);
      if (!sessionResult.ok) {
        await logAuthEvent(db, "login_blocked", { actor: { username: String(member.auth?.username ?? ""), memberId: String(member.memberId ?? "") }, ...requestMeta(request), detail: { reason: sessionResult.error } });
        return NextResponse.json(
          { error: sessionResult.error },
          { status: sessionResult.status },
        );
      }

      await clearAttempts(db, attemptsKey);
      const meta = requestMeta(request);
      const where = await recordSignIn(db, { kind: "member", filter: { _id: member._id }, knownRaw: member.auth?.knownDevices, accountKey: attemptsKey }, meta);
      await logAuthEvent(db, "login", {
        actor: actorFromSession({ ...sessionResult.sessionData, username: sessionResult.user.username }),
        ...meta, detail: { account: "member", device: where.label, place: where.place, newDevice: where.newDevice, newCountry: where.newCountry, remember: wantsRemember },
      });
      if (where.warn) await notifyNewSignIn(member.contact?.primaryEmail ?? member.contact?.email, String(member.personalInfo?.firstName ?? ""), where);
      const parts = await createSessionCookieParts(withLifetime(sessionResult.sessionData, wantsRemember, authSettings));
      const resBody: Record<string, unknown> = {
        success: true,
        forcePasswordChange: sessionResult.forcePasswordChange,
        clubPortalOrigin: sessionResult.clubPortalOrigin,
        associationPortalOrigin: sessionResult.associationPortalOrigin,
        user: sessionResult.user,
      };
      if (
        shouldReturnSessionJwtForCrossHostLogin(
          request,
          sessionResult.user.role,
          sessionResult.associationPortalOrigin,
          sessionResult.clubPortalOrigin,
        )
      ) {
        resBody.sessionJwt = parts.value;
      }
      const res = NextResponse.json(resBody);
      const { domain: _domain, ...hostOnly } = parts.options;
      void _domain;
      res.cookies.set(activeSessionCookieName(), parts.value, hostOnly);
      return res;
    }

    // ── 3. Not found in either collection: same answer, same counting, as a wrong password ──
    return wrongPassword({ username: loginIdentifier });
  } catch (error: unknown) {
    console.error("💥 Login error:", error);
    if (isMongoAuthError(error)) {
      return NextResponse.json(
        { error: "Database authentication failed. Check MongoDB username/password and auth source in MONGODB_URI." },
        { status: 503 },
      );
    }
    if (isMongoConnectionError(error)) {
      return NextResponse.json(
        { error: "Database is unreachable. Check MongoDB network access and URI host configuration." },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "Authentication failed" },
      { status: 500 },
    );
  }
}
