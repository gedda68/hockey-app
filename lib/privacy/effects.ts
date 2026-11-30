// lib/privacy/effects.ts
// What an objection or a restriction does to the member's record, straight away.

import type { Db } from "mongodb";
import { CHANNELS, mergePrefs, type Category } from "@/lib/notifications/prefs";

/** Optional categories: switched off on every channel except in the app when someone objects to marketing. */
export const OPTIONAL_CATEGORIES: readonly Category[] = ["announcements", "events", "surveys", "awards"];

/** Stops marketing and optional messages. Messages needed to run membership (fees, approvals, nominations) are left as the person set them. */
export async function applyObjection(db: Db, memberId: string, requestId: string, now = new Date()): Promise<void> {
  const m = await db.collection("members").findOne({ memberId }, { projection: { notificationPrefs: 1 } });
  const prefs = mergePrefs(m?.notificationPrefs);
  for (const c of OPTIONAL_CATEGORIES) for (const ch of CHANNELS) if (ch !== "inApp") prefs.categories[c][ch] = false;
  await db.collection("members").updateOne({ memberId }, {
    $set: { notificationPrefs: prefs, "fanPreferences.weeklyTipsEmail": false, marketingOptOut: { at: now.toISOString(), requestId } },
  });
}

/** Marks the record so it is stored but not used for anything optional while a dispute or accuracy check is open. */
export async function applyRestriction(db: Db, memberId: string, requestId: string, now = new Date()): Promise<void> {
  await db.collection("members").updateOne({ memberId }, { $set: { processingRestricted: { since: now.toISOString(), requestId } } });
}

export async function liftRestriction(db: Db, memberId: string): Promise<void> {
  await db.collection("members").updateOne({ memberId }, { $unset: { processingRestricted: "" } });
}
