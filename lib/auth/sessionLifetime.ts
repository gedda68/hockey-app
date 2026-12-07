// lib/auth/sessionLifetime.ts
// How long a sign-in lasts. By default 12 hours, kept in a cookie that ends when the browser closes. People
// without any admin-area role may tick "keep me signed in on this device": the cookie then lasts 14 days and
// the idle sign-out is skipped. Administrator and other staff roles can never use it.
// Pure, so the login route, the cookie code and the browser share the rules.

import { isAdminRole } from "@/lib/auth/adminRouteAccess";

export const SESSION_HOURS_DEFAULT = 12;
export const SESSION_HOURS_MIN = 1;
export const SESSION_HOURS_MAX = 72;
export const REMEMBER_DAYS_DEFAULT = 14;
export const REMEMBER_DAYS_MAX = 30;

const clamp = (v: unknown, min: number, max: number, dflt: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
export const clampSessionHours = (v: unknown) => clamp(v, SESSION_HOURS_MIN, SESSION_HOURS_MAX, SESSION_HOURS_DEFAULT);
export const clampRememberDays = (v: unknown) => clamp(v, 1, REMEMBER_DAYS_MAX, REMEMBER_DAYS_DEFAULT);

/** "Remember me" is for personal devices: never for a role that can open the admin area. */
export const canRemember = (role: string | null | undefined) => !isAdminRole(String(role ?? ""));

export interface LifetimeSettings { sessionHours: number; rememberDays: number; allowRemember: boolean }

/** The hours this sign-in lasts, and whether it is a remembered one. */
export function lifetimeFor(
  opts: { wantsRemember: boolean; role: string },
  s: LifetimeSettings,
): { remember: boolean; hours: number } {
  const remember = !!opts.wantsRemember && s.allowRemember && canRemember(opts.role);
  return { remember, hours: remember ? s.rememberDays * 24 : s.sessionHours };
}

/** Whether the browser should skip the idle sign-out for this person right now. */
export const skipsIdleSignOut = (remembered: boolean | undefined, currentRole: string | null | undefined) =>
  !!remembered && canRemember(currentRole);
