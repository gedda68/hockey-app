// lib/auth/logoutDestination.ts
// Where a person lands after signing out: always the top-level site (e.g. http://localhost:3001/), never a
// club or association site. Pure, so the logout route and the tests share it.

export type LogoutTarget = "home" | "login";

export interface LogoutDestinationInput {
  target: LogoutTarget;
  /** Top-level site origin, e.g. http://localhost:3001 (no club/association subdomain). */
  apexOrigin: string;
  /** Reason shown on the sign-in page, e.g. "idle". */
  reason?: string | null;
}

export function logoutDestination(i: LogoutDestinationInput): string {
  const origin = i.apexOrigin.replace(/\/+$/, "");
  if (i.target === "login") {
    const reason = i.reason && /^[a-z-]+$/.test(i.reason) ? `?reason=${i.reason}` : "";
    return `${origin}/login${reason}`;
  }
  return `${origin}/`;
}

// ── Idle sign-out: back to the club or association home the person was working in ──────────────────

/** `/clubs/{slug}` or `/associations/{slug}` (nothing deeper, nothing external), otherwise "/". */
export function safeHomePath(p: unknown): string {
  const v = typeof p === "string" ? p.trim() : "";
  return /^\/(clubs|associations)\/[a-z0-9][a-z0-9-]{0,79}$/.test(v) ? v : "/";
}

/**
 * Where to land after an idle sign-out. A club or association host (tenantOrigin) lands on its own home page;
 * on the top-level site, on the club/association page the person was in (returnPath), else the home page.
 */
export function idleDestination(i: { apexOrigin: string; tenantOrigin?: string | null; returnPath?: unknown }): string {
  const base = (i.tenantOrigin || i.apexOrigin).replace(/\/+$/, "");
  const path = i.tenantOrigin ? "/" : safeHomePath(i.returnPath);
  return `${base}${path}?reason=idle`;
}
