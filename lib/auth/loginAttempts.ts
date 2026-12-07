// lib/auth/loginAttempts.ts
// Failed-password counters, kept in the `login_attempts` collection (one document per login key).

import type { Db } from "mongodb";
import { emptyAttempts, isLocked, registerFailure, type AttemptState } from "@/lib/auth/lockout";

const COLL = "login_attempts";

export async function getAttempts(db: Db, key: string): Promise<AttemptState> {
  const d = await db.collection(COLL).findOne({ _id: key as never });
  if (!d) return emptyAttempts();
  return {
    fails: Number(d.fails) || 0, lockCount: Number(d.lockCount) || 0,
    lockedUntil: d.lockedUntil ? new Date(d.lockedUntil) : null, lastFailedAt: d.lastFailedAt ? new Date(d.lastFailedAt) : null,
  };
}

/** Records a wrong password. Returns the new state and whether it caused a lock. */
export async function recordFailure(db: Db, key: string, now = new Date()): Promise<{ state: AttemptState; locked: boolean }> {
  const r = registerFailure(await getAttempts(db, key), now);
  await db.collection(COLL).updateOne({ _id: key as never }, { $set: { ...r.state, updatedAt: now } }, { upsert: true });
  return r;
}

/** A correct password (or an admin unlock) clears everything for this login. */
export async function clearAttempts(db: Db, key: string): Promise<void> {
  await db.collection(COLL).deleteOne({ _id: key as never });
}

/** The keys that are locked right now, for showing "Locked" in the admin list. */
export async function lockedKeys(db: Db, keys: string[], now = new Date()): Promise<Map<string, Date>> {
  const out = new Map<string, Date>();
  if (keys.length === 0) return out;
  const docs = await db.collection(COLL).find({ _id: { $in: keys as never[] }, lockedUntil: { $gt: now } }).toArray();
  for (const d of docs) out.set(String(d._id), new Date(d.lockedUntil));
  return out;
}

export { isLocked };
