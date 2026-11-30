// lib/selection/conflictFacts.ts — loads two people and says whether one has a conflict with the other.
import type { Db } from "mongodb";
import { guardianIdsFor } from "@/lib/access/guardians";
import { conflictReasons, personFrom, type ConflictOptions, type Person } from "@/lib/selection/conflict";

export async function loadPerson(db: Db, memberId: string): Promise<Person | null> {
  if (!memberId) return null;
  const m = await db.collection("members").findOne({ memberId });
  return m ? personFrom(m, await guardianIdsFor(db, m)) : null;
}

/** Reasons `judgeMemberId` must not act on `nomineeMemberId`; empty when there is no conflict. */
export async function conflictBetween(db: Db, judgeMemberId: string, nomineeMemberId: string, opts: ConflictOptions): Promise<string[]> {
  if (!judgeMemberId || !nomineeMemberId) return [];
  const [j, n] = await Promise.all([loadPerson(db, judgeMemberId), loadPerson(db, nomineeMemberId)]);
  return j && n ? conflictReasons(j, n, opts) : judgeMemberId === nomineeMemberId ? ["this is you"] : [];
}
