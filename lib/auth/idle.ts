// lib/auth/idle.ts
// Pure helpers for the idle sign-out (the timer itself lives in AuthContext).

import { clampIdleMinutes } from "@/lib/auth/accountRules";

export const LAST_ACTIVITY_KEY = "lastActivityAt";

/** Idle time-out in ms from a setting (minutes, 1-60, default 5). */
export const idleMs = (minutes: unknown) => clampIdleMinutes(minutes) * 60_000;

/** True when the last activity is older than the allowed idle time. A missing time counts as "just now". */
export function idleExpired(lastActivityAt: number | null | undefined, now: number, minutes: unknown): boolean {
  if (lastActivityAt === null || lastActivityAt === undefined || !Number.isFinite(lastActivityAt)) return false;
  return now - lastActivityAt >= idleMs(minutes);
}

/** The club or association home page the person is in, from the current path ("/clubs/chc/news" → "/clubs/chc"). */
export function homePathFromLocation(pathname: string): string | undefined {
  const m = /^\/(clubs|associations)\/([a-z0-9][a-z0-9-]{0,79})(?:\/|$)/.exec(pathname);
  return m ? `/${m[1]}/${m[2]}` : undefined;
}

/**
 * The last-activity record is tied to the sign-in it was written for (the session's issue time), so activity
 * left over from an earlier sign-in never signs a fresh one out.
 */
export const encodeActivity = (sessionIssuedAt: number | null | undefined, at: number) => `${sessionIssuedAt ?? 0}:${at}`;

export function lastActivityFor(raw: string | null | undefined, sessionIssuedAt: number | null | undefined): number | null {
  // Without an issue time we can't tell this sign-in's activity from an older one's, so don't trust it.
  if (!raw || !sessionIssuedAt) return null;
  const [iat, t] = raw.split(":");
  if (Number(iat) !== Number(sessionIssuedAt ?? 0)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
