// app/api/auth/logout/route.ts
// Logout endpoint. Replies with where to send the person next: always the top-level site.
//
// The session cookie is host-only, so signing out on a club/association host leaves the top-level site's own
// cookie (from the sign-in there) alive, and the public header would still say "Logout". When the request comes
// from a tenant host, the person is therefore sent through this route's GET on the top-level site, which clears
// that cookie too and then lands on the destination.

import { NextRequest, NextResponse } from "next/server";
import { deleteSession, expiredSessionCookieHeaders } from "@/lib/auth/session";
import { idleDestination, logoutDestination, type LogoutTarget } from "@/lib/auth/logoutDestination";
import { actorFromSession, logAuthEvent, requestMeta } from "@/lib/auth/authEvents";
import { getSession } from "@/lib/auth/session";
import { getDatabase } from "@/lib/mongodb";
import { extractPortalSlugFromHost } from "@/lib/tenant/portalHost";
import { buildApexSiteOrigin, extractPortalSlugFromTenantOrigin } from "@/lib/tenant/subdomainUrls";

function targetOf(to: unknown): LogoutTarget {
  return to === "login" ? "login" : "home";
}
function reasonOf(r: unknown): string | null {
  return typeof r === "string" ? r.slice(0, 20) : null;
}

async function clear(res: NextResponse) {
  await deleteSession();
  for (const h of expiredSessionCookieHeaders()) res.headers.append("Set-Cookie", h);
}

async function recordSignOut(request: NextRequest, reason: string | null) {
  try {
    const session = await getSession();
    if (!session) return;
    await logAuthEvent(await getDatabase(), reason === "idle" ? "idle_logout" : "logout", { actor: actorFromSession(session), ...requestMeta(request) });
  } catch {
    // signing out must always work
  }
}

export async function POST(request: NextRequest) {
  let body: { to?: string; reason?: string; returnPath?: string } = {};
  try {
    body = await request.json();
  } catch {
    // no body: older callers
  }
  const target = targetOf(body.to);
  const reason = reasonOf(body.reason);
  const apexOrigin = buildApexSiteOrigin();
  await recordSignOut(request, reason);
  const idle = reason === "idle";
  const host = request.headers.get("host");
  const tenantHere = !!extractPortalSlugFromHost(host);
  const tenantOrigin = tenantHere ? `${request.nextUrl.protocol}//${host}` : null;
  // An idle sign-out returns to the club or association home the person was in; a normal one goes to the top-level site.
  const destination = idle
    ? idleDestination({ apexOrigin, tenantOrigin, returnPath: body.returnPath })
    : logoutDestination({ target, apexOrigin, reason });

  let redirectTo = destination;
  try {
    const onApex = new URL(apexOrigin).host === host;
    if (!onApex) {
      // Clear the top-level site's cookie too, then continue to the destination.
      const q = new URLSearchParams({ to: target });
      if (reason) q.set("reason", reason);
      if (idle && tenantOrigin) q.set("next", tenantOrigin);
      redirectTo = `${apexOrigin.replace(/\/+$/, "")}/api/auth/logout?${q}`;
    }
  } catch {
    // keep the plain destination
  }

  const res = NextResponse.json({ success: true, redirectTo });
  await clear(res);
  return res;
}

/** Top-level site: clear this host's session cookie and continue to the destination. */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const reason = reasonOf(sp.get("reason"));
  const next = sp.get("next");
  // Only ever hand the person back to one of our own club/association hosts.
  const tenantOrigin = reason === "idle" && next && extractPortalSlugFromTenantOrigin(next) ? new URL(next).origin : null;
  const destination = tenantOrigin
    ? idleDestination({ apexOrigin: buildApexSiteOrigin(), tenantOrigin })
    : logoutDestination({ target: targetOf(sp.get("to")), apexOrigin: buildApexSiteOrigin(), reason });
  const res = NextResponse.redirect(destination, 303);
  await clear(res);
  return res;
}
