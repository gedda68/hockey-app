// proxy.ts
// Server-side route protection — runs on Edge before every request.
// Uses the same JWT secret as lib/auth/session.ts

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { activeScopedRoles, evaluateAdminRouteAccess, isAdminRole, SELF_SERVICE_LANDING } from "@/lib/auth/adminRouteAccess";
import { ssoAutoRedirectFromMiddleware } from "@/lib/auth/oidc/config";
import { tenantHostRedirectUrl } from "@/lib/tenant/middlewareTenantRedirect";
import { tryApexToTenantPublicRedirect } from "@/lib/tenant/publicApexTenantRedirect";
import {
  logPublicTelemetry,
  telemetryFromRequestLike,
} from "@/lib/observability/publicTelemetry";
import {
  RESOLVED_PORTAL_SLUG_HEADER,
  resolvePortalSlugForRequest,
} from "@/lib/tenant/portalHost";
import { activeSessionCookieName } from "@/lib/auth/cookieName";

// Read lazily: a missing secret fails the request that needs it (never signs
// or accepts tokens), but doesn't break `next build`, which imports this
// module while collecting page data.
let cachedKey: Uint8Array | null = null;
function getKey(): Uint8Array {
  if (cachedKey) return cachedKey;
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET environment variable is not set");
  cachedKey = new TextEncoder().encode(secret);
  return cachedKey;
}

function nextWithResolvedPortalSlug(request: NextRequest): NextResponse {
  const headers = new Headers(request.headers);
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  const queryPortal = request.nextUrl.searchParams.get("portal");
  const slug = resolvePortalSlugForRequest(host, queryPortal);
  if (slug) headers.set(RESOLVED_PORTAL_SLUG_HEADER, slug);
  else headers.delete(RESOLVED_PORTAL_SLUG_HEADER);
  return NextResponse.next({ request: { headers } });
}

interface ScopedRole {
  role: string;
  scopeType: "global" | "association" | "club" | "team";
  scopeId?: string;
}

interface SessionData {
  role: string;
  scopedRoles?: ScopedRole[];
  associationId?: string | null;
  associationLevel?: "national" | "state" | "city" | "district";
  clubId?: string | null;
  clubSlug?: string | null;
  memberId?: string | null;
  forcePasswordChange?: boolean;
  twoStepRequired?: boolean;
  portalSubdomain?: string | null;
}

async function getSession(req: NextRequest): Promise<SessionData | null> {
  const token = req.cookies.get(activeSessionCookieName())?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getKey(), { algorithms: ["HS256"] });
    return payload as unknown as SessionData;
  } catch {
    return null;
  }
}

// Routes requiring login but no role restriction
const AUTH_REQUIRED_PATHS = ["/change-password", "/two-step"];

// Fully public paths — skip all auth checks
function isPublicPath(path: string): boolean {
  const PUBLIC_PREFIXES = [
    "/login",
    "/",
    "/contact",
    "/privacy",
    "/report-concern",
    "/help",
    "/manifest.webmanifest",
    "/sw.js",
    "/offline.html",
    "/about",
    "/competitions",
    "/associations",
    "/play",
    "/representative",
    "/tournaments",
    "/nominate",
    "/nomination-status",
    "/survey",
    "/rsvp",
    "/clubs",
    "/officials",
    "/shop",
    "/shop-order",
    "/ticket",
    "/overlay",
    "/api/ingest/match-suggestions",
    "/api/payments/paypal",
    "/api/member/payments/checkout",
    "/news",
    "/search",
    "/figures",
    "/shared",
    "/api/auth/login",
    "/api/auth/two-step",
    "/api/auth/consume-session",
    "/api/auth/logout",
    "/api/auth/session",
    "/api/auth/me",
    "/api/auth/idle-settings",
    "/api/auth/forgot-password",
    "/api/auth/forgot-username",
    "/api/auth/reset-password",
    "/api/auth/switch-persona",
    "/api/auth/change-password",
    "/api/member/my-fees",
    "/api/member/my-umpire-assignments",
    "/api/member/my-roles",
    "/api/member/payments/simulate",
    "/api/clubs",
    "/api/events",
    "/api/news",
    "/api/search",
    "/api/competitions",
    "/api/fixtures",
    "/api/calendar",
    "/api/standings",
    "/api/players/lookup",
    "/api/nominations",
    "/api/nominations/windows",
    "/api/rep-nominations",
    "/api/tournaments",
    "/api/rep-tournament-fixtures",
    "/api/associations",
    "/api/public",
    // The fantasy league has its own fan sign-in (not the staff or member session); each route checks it itself.
    "/league",
    "/api/league",
    // Private files: the route decides (signed in, or a photo its owner consented to show publicly)
    "/api/files",
    "/api/cron",
    "/api/rosters",
    "/_next",
    "/favicon",
    "/icons",
    "/images",
    "/public",
    // Files uploaded for the public site (news pictures, event documents) must load for signed-out visitors
    "/avatars",
    "/uploads/news",
    "/uploads/events",
  ];

  if (path === "/") return true;
  return PUBLIC_PREFIXES.some(
    (prefix) =>
      path === prefix ||
      path.startsWith(prefix + "/") ||
      path.startsWith(prefix + "?"),
  );
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const hostHeader = request.headers.get("x-forwarded-host") ?? request.headers.get("host");

  // 0. Login / auth UI — always allow (belt-and-suspenders; avoids any redirect loop if
  //    path matching or list drift ever misses `/login` or `/admin/login`).
  if (
    path === "/login" ||
    path.startsWith("/login/") ||
    path === "/admin/login" ||
    path.startsWith("/admin/login/")
  ) {
    return nextWithResolvedPortalSlug(request);
  }

  // 0.5 Apex → tenant for public org URLs (/clubs/…, /associations/…, optional fallback prefixes)
  const apexTenantRedirect = await tryApexToTenantPublicRedirect(request);
  if (apexTenantRedirect) {
    logPublicTelemetry("tenant.redirect", {
      ...telemetryFromRequestLike({ hostHeader, pathname: path }),
      kind: "apex_to_tenant",
    });
    return apexTenantRedirect;
  }

  // 1. Skip fully public paths
  if (isPublicPath(path)) return nextWithResolvedPortalSlug(request);

  // 2. Get session
  const session = await getSession(request);

  // 3. Unauthenticated → OIDC SSO (optional) or login
  if (!session) {
    if (ssoAutoRedirectFromMiddleware()) {
      const sso = new URL("/api/auth/sso", request.url);
      sso.searchParams.set("callbackUrl", request.nextUrl.href);
      return NextResponse.redirect(sso);
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("callbackUrl", request.nextUrl.href);
    return NextResponse.redirect(loginUrl);
  }

  // 4. Force password change
  if (
    session.forcePasswordChange &&
    !path.startsWith("/change-password") &&
    !path.startsWith("/api/")
  ) {
    const changeUrl = new URL("/change-password", request.url);
    changeUrl.searchParams.set("force", "1");
    return NextResponse.redirect(changeUrl);
  }

  // 4b. Administrators must set up two-step verification before using anything else
  if (
    session.twoStepRequired &&
    !path.startsWith("/two-step") &&
    !path.startsWith("/change-password") &&
    !path.startsWith("/api/")
  ) {
    const setupUrl = new URL("/two-step", request.url);
    setupUrl.searchParams.set("setup", "1");
    return NextResponse.redirect(setupUrl);
  }

  // 5. Auth-required (any logged-in user)
  if (AUTH_REQUIRED_PATHS.some((p) => path.startsWith(p))) {
    return nextWithResolvedPortalSlug(request);
  }

  // 5b. Keep /admin and /portal on the session’s tenant host ({slug}.{root})
  const tenantRedirect = tenantHostRedirectUrl({
    pathname: path,
    search: request.nextUrl.search,
    hostHeader,
    portalSubdomain: session.portalSubdomain,
    role: session.role || "public",
  });
  if (tenantRedirect) {
    logPublicTelemetry("tenant.redirect", {
      ...telemetryFromRequestLike({ hostHeader, pathname: path }),
      kind: "admin_host_enforce",
    });
    return NextResponse.redirect(tenantRedirect);
  }

  // 6. Admin + portal route RBAC (see lib/auth/adminRouteAccess.ts)
  const decision = evaluateAdminRouteAccess(path, {
    role: session.role || "public",
    scopedRoles: activeScopedRoles({ role: session.role || "public", scopedRoles: session.scopedRoles, associationId: session.associationId, clubId: session.clubId }),
    associationId: session.associationId,
    clubId: session.clubId,
    clubSlug: session.clubSlug,
  });

  if (decision === "deny") {
    // People without an admin area (members, players, imported staff roles) who land on /admin or the
    // admin dashboard go to their own registration page instead of an "Access denied" screen.
    if (
      /^\/admin\/?$/.test(path) ||
      (/^\/admin\/dashboard\/?$/.test(path) && !isAdminRole(session.role || "public"))
    ) {
      return NextResponse.redirect(new URL(SELF_SERVICE_LANDING, request.url));
    }
    if (path.startsWith("/api/")) {
      logPublicTelemetry("access.deny", {
        ...telemetryFromRequestLike({ hostHeader, pathname: path }),
        isApi: true,
        role: session.role || "public",
      });
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    logPublicTelemetry("access.deny", {
      ...telemetryFromRequestLike({ hostHeader, pathname: path }),
      isApi: false,
      role: session.role || "public",
    });
    return NextResponse.redirect(new URL("/unauthorized", request.url));
  }

  return nextWithResolvedPortalSlug(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons|images|public).*)"],
};

