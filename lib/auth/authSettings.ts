// lib/auth/authSettings.ts
// Sign-in settings kept in the database (collection `auth_settings`, one document): the idle time-out and the
// age below which a junior has no login of their own.

import type { Db } from "mongodb";
import { clampRememberDays, clampSessionHours, REMEMBER_DAYS_DEFAULT, SESSION_HOURS_DEFAULT } from "@/lib/auth/sessionLifetime";
import {
  clampIdleMinutes, clampJuniorLoginAge, IDLE_DEFAULT_MINUTES, JUNIOR_LOGIN_AGE_DEFAULT,
} from "@/lib/auth/accountRules";

export interface AuthSettings {
  idleMinutes: number; juniorLoginAge: number;
  /** How long a normal sign-in lasts (hours). */
  sessionHours: number;
  /** Let people without an admin-area role tick "keep me signed in on this device". */
  allowRemember: boolean;
  /** How long a remembered sign-in lasts (days). */
  rememberDays: number;
  /** Administrators (super, association, club) must use two-step verification. */
  twoStepForAdmins: boolean;
}
export const DEFAULT_AUTH_SETTINGS: AuthSettings = {
  idleMinutes: IDLE_DEFAULT_MINUTES, juniorLoginAge: JUNIOR_LOGIN_AGE_DEFAULT,
  sessionHours: SESSION_HOURS_DEFAULT, allowRemember: true, rememberDays: REMEMBER_DAYS_DEFAULT, twoStepForAdmins: true,
};

export async function getAuthSettings(db: Db): Promise<AuthSettings> {
  const doc = await db.collection("auth_settings").findOne({ _id: "auth" } as never);
  return {
    idleMinutes: clampIdleMinutes(doc?.idleMinutes),
    juniorLoginAge: clampJuniorLoginAge(doc?.juniorLoginAge),
    sessionHours: clampSessionHours(doc?.sessionHours),
    allowRemember: doc?.allowRemember !== false,
    rememberDays: clampRememberDays(doc?.rememberDays),
    twoStepForAdmins: doc?.twoStepForAdmins !== false,
  };
}

export async function saveAuthSettings(db: Db, patch: Partial<AuthSettings>, by: string): Promise<AuthSettings> {
  const cur = await getAuthSettings(db);
  const next: AuthSettings = {
    idleMinutes: patch.idleMinutes === undefined ? cur.idleMinutes : clampIdleMinutes(patch.idleMinutes),
    juniorLoginAge: patch.juniorLoginAge === undefined ? cur.juniorLoginAge : clampJuniorLoginAge(patch.juniorLoginAge),
    sessionHours: patch.sessionHours === undefined ? cur.sessionHours : clampSessionHours(patch.sessionHours),
    allowRemember: patch.allowRemember === undefined ? cur.allowRemember : patch.allowRemember !== false,
    rememberDays: patch.rememberDays === undefined ? cur.rememberDays : clampRememberDays(patch.rememberDays),
    twoStepForAdmins: patch.twoStepForAdmins === undefined ? cur.twoStepForAdmins : patch.twoStepForAdmins !== false,
  };
  await db.collection("auth_settings").updateOne(
    { _id: "auth" } as never,
    { $set: { ...next, updatedAt: new Date(), updatedBy: by } },
    { upsert: true },
  );
  return next;
}
