// lib/auth/authSettings.ts
// Sign-in settings kept in the database (collection `auth_settings`, one document): the idle time-out and the
// age below which a junior has no login of their own.

import type { Db } from "mongodb";
import {
  clampIdleMinutes, clampJuniorLoginAge, IDLE_DEFAULT_MINUTES, JUNIOR_LOGIN_AGE_DEFAULT,
} from "@/lib/auth/accountRules";

export interface AuthSettings { idleMinutes: number; juniorLoginAge: number }
export const DEFAULT_AUTH_SETTINGS: AuthSettings = { idleMinutes: IDLE_DEFAULT_MINUTES, juniorLoginAge: JUNIOR_LOGIN_AGE_DEFAULT };

export async function getAuthSettings(db: Db): Promise<AuthSettings> {
  const doc = await db.collection("auth_settings").findOne({ _id: "auth" } as never);
  return {
    idleMinutes: clampIdleMinutes(doc?.idleMinutes),
    juniorLoginAge: clampJuniorLoginAge(doc?.juniorLoginAge),
  };
}

export async function saveAuthSettings(db: Db, patch: Partial<AuthSettings>, by: string): Promise<AuthSettings> {
  const cur = await getAuthSettings(db);
  const next: AuthSettings = {
    idleMinutes: patch.idleMinutes === undefined ? cur.idleMinutes : clampIdleMinutes(patch.idleMinutes),
    juniorLoginAge: patch.juniorLoginAge === undefined ? cur.juniorLoginAge : clampJuniorLoginAge(patch.juniorLoginAge),
  };
  await db.collection("auth_settings").updateOne(
    { _id: "auth" } as never,
    { $set: { ...next, updatedAt: new Date(), updatedBy: by } },
    { upsert: true },
  );
  return next;
}
