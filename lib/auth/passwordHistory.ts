// lib/auth/passwordHistory.ts
// Stops the same password coming back straight away: the hashes of the last few passwords are kept on the login
// (users.passwordHistory / members auth.passwordHistory) and a new password is compared against them.

import bcrypt from "bcryptjs";

export const PASSWORD_HISTORY = 5;

/** True when `plain` matches the current password or one of the last few. */
export async function isReusedPassword(plain: string, currentHash: string | undefined | null, history: string[] | undefined | null): Promise<boolean> {
  for (const h of [currentHash, ...(history ?? [])]) {
    if (h && (await bcrypt.compare(plain, h))) return true;
  }
  return false;
}

/** The history to store when a login moves off `currentHash`. */
export function nextHistory(currentHash: string | undefined | null, history: string[] | undefined | null): string[] {
  return [currentHash, ...(history ?? [])].filter((h): h is string => !!h).slice(0, PASSWORD_HISTORY);
}

export const REUSED_MESSAGE = `Choose a password you haven't used recently (not one of your last ${PASSWORD_HISTORY}).`;
