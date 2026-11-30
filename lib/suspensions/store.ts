// lib/suspensions/store.ts — suspensions in force for people, from the database.
import type { Db } from "mongodb";
import { activeFor, type Activity, type SuspensionLike } from "@/lib/suspensions/rules";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Suspensions in force on `at` for these members and this activity, keyed by memberId. */
export async function suspensionsInForce(db: Db, memberIds: string[], activity: Activity, at: Date = new Date()): Promise<Map<string, Doc[]>> {
  const out = new Map<string, Doc[]>();
  if (!memberIds.length) return out;
  const rows = (await db.collection("member_suspensions").find({ memberId: { $in: memberIds }, status: "active" }).toArray()) as Doc[];
  for (const id of new Set(rows.map((r) => String(r.memberId)))) {
    const active = activeFor(rows.filter((r) => r.memberId === id) as unknown as (SuspensionLike & Doc)[], activity, at);
    if (active.length) out.set(id, active);
  }
  return out;
}
