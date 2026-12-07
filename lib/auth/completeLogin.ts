// lib/auth/completeLogin.ts
// The last step of signing in, shared by the password step and the two-step verification step: record the
// sign-in (device, place, audit event, new-device email), then issue the session cookie.

import { NextRequest, NextResponse } from "next/server";
import type { Db } from "mongodb";
import { createSessionCookieParts, type SessionData } from "@/lib/auth/session";
import type { AuthSettings } from "@/lib/auth/authSettings";
import { notifyNewSignIn, recordSignIn } from "@/lib/auth/signInHistory";
import { lifetimeFor } from "@/lib/auth/sessionLifetime";
import { pickTenantOriginForLogin } from "@/lib/auth/postLoginTenant";
import { activeSessionCookieName } from "@/lib/auth/cookieName";
import { clearAttempts } from "@/lib/auth/loginAttempts";
import { actorFromSession, logAuthEvent, requestMeta, rolesOfUserDoc } from "@/lib/auth/authEvents";
import { hasTwoStep, twoStepRequiredFor } from "@/lib/auth/twoStep";
import type { Document } from "mongodb";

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


export interface SessionResultOk {
  sessionData: SessionData;
  forcePasswordChange: boolean;
  clubPortalOrigin?: string | null;
  associationPortalOrigin?: string | null;
  user: { role: string; username?: string } & Record<string, unknown>;
}

export async function completeLogin(
  request: NextRequest,
  db: Db,
  a: {
    kind: "user" | "member";
    doc: Document;
    sessionResult: SessionResultOk;
    attemptsKey: string;
    wantsRemember: boolean;
    settings: AuthSettings;
    /** Signed in using a second step (shown in the audit log). */
    twoStep?: "app" | "email" | "backup";
  },
): Promise<NextResponse> {
  const { kind, doc, sessionResult, attemptsKey } = a;
  await clearAttempts(db, attemptsKey);
  const meta = requestMeta(request);
  const known = kind === "user" ? doc.knownDevices : doc.auth?.knownDevices;
  const where = await recordSignIn(db, { kind, filter: { _id: doc._id }, knownRaw: known, accountKey: attemptsKey }, meta);
  const actor = kind === "user"
    ? { ...actorFromSession(sessionResult.sessionData), roles: rolesOfUserDoc(doc) }
    : actorFromSession({ ...sessionResult.sessionData, username: sessionResult.user.username });
  await logAuthEvent(db, "login", {
    actor, ...meta,
    detail: { account: kind === "user" ? "staff" : "member", device: where.label, place: where.place, newDevice: where.newDevice, newCountry: where.newCountry, remember: a.wantsRemember, ...(a.twoStep ? { twoStep: a.twoStep } : {}) },
  });
  if (where.warn) {
    const to = kind === "user" ? doc.email : (doc.contact?.primaryEmail ?? doc.contact?.email);
    const first = kind === "user" ? doc.firstName : doc.personalInfo?.firstName;
    await notifyNewSignIn(to, String(first ?? ""), where);
  }

  const enrolled = hasTwoStep(kind === "user" ? doc.twoStep : doc.auth?.twoStep);
  const mustSetUp = !enrolled && twoStepRequiredFor(sessionResult.sessionData.role, a.settings.twoStepForAdmins);
  const sd = withLifetime({ ...sessionResult.sessionData, ...(mustSetUp ? { twoStepRequired: true } : {}) }, a.wantsRemember, a.settings);
  const parts = await createSessionCookieParts(sd);
  const resBody: Record<string, unknown> = {
    success: true,
    forcePasswordChange: sessionResult.forcePasswordChange,
    twoStepSetup: mustSetUp,
    clubPortalOrigin: sessionResult.clubPortalOrigin,
    associationPortalOrigin: sessionResult.associationPortalOrigin,
    user: sessionResult.user,
  };
  if (shouldReturnSessionJwtForCrossHostLogin(request, sessionResult.user.role, sessionResult.associationPortalOrigin, sessionResult.clubPortalOrigin)) {
    resBody.sessionJwt = parts.value;
  }
  const res = NextResponse.json(resBody);
  // Host-only on this origin; cross-host tenants use `sessionJwt` + `/api/auth/consume-session`.
  const { domain: _domain, ...hostOnly } = parts.options;
  void _domain;
  res.cookies.set(activeSessionCookieName(), parts.value, hostOnly);
  return res;
}
