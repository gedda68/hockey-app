// lib/auth/lockout.ts
// Lock a login after repeated wrong passwords. Pure: the database side is lib/auth/loginAttempts.ts.
//
// Five wrong passwords lock the login for 15 minutes. Each further lock lasts longer (30 min, 1 h, 4 h, 24 h)
// until a successful sign-in clears the count. Failures more than an hour apart don't add up.
// The same rule applies whether or not the name typed belongs to a real login, so a lock can't be used to
// discover which logins exist (see attemptKey).

export const MAX_FAILURES = 5;
export const LOCK_MINUTES = [15, 30, 60, 240, 1440] as const;
export const FAILURE_WINDOW_MINUTES = 60;

export interface AttemptState {
  fails: number;
  /** How many times this login has been locked since its last successful sign-in. */
  lockCount: number;
  lockedUntil: Date | null;
  lastFailedAt: Date | null;
}

export const emptyAttempts = (): AttemptState => ({ fails: 0, lockCount: 0, lockedUntil: null, lastFailedAt: null });

export const isLocked = (s: AttemptState, now = new Date()) => !!s.lockedUntil && s.lockedUntil.getTime() > now.getTime();

export const minutesLeft = (s: AttemptState, now = new Date()) =>
  isLocked(s, now) ? Math.max(1, Math.ceil((s.lockedUntil!.getTime() - now.getTime()) / 60_000)) : 0;

/** The state after one more wrong password, and whether this one caused a lock. */
export function registerFailure(prev: AttemptState, now = new Date()): { state: AttemptState; locked: boolean } {
  if (isLocked(prev, now)) return { state: prev, locked: false };
  const stale = !prev.lastFailedAt || now.getTime() - prev.lastFailedAt.getTime() > FAILURE_WINDOW_MINUTES * 60_000;
  const fails = (stale ? 0 : prev.fails) + 1;
  if (fails >= MAX_FAILURES) {
    const minutes = LOCK_MINUTES[Math.min(prev.lockCount, LOCK_MINUTES.length - 1)];
    return {
      locked: true,
      state: { fails: 0, lockCount: prev.lockCount + 1, lockedUntil: new Date(now.getTime() + minutes * 60_000), lastFailedAt: now },
    };
  }
  return { locked: false, state: { ...prev, fails, lastFailedAt: now, lockedUntil: null } };
}

/**
 * What the counters are keyed on. A real login is keyed by the account (so username and email share one
 * counter); a name that matches nothing is keyed by what was typed. Both lock identically.
 */
export function attemptKey(account: { kind: "user" | "member"; id: string } | null, typed: string): string {
  return account ? `${account.kind === "user" ? "u" : "m"}:${account.id}` : `x:${typed.trim().toLowerCase().slice(0, 120)}`;
}

/** The message shown when a login is locked. Same wording for every name. */
export const lockedMessage = (minutes: number) =>
  `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}, or reset your password.`;
