// lib/analytics/namedPlayers.ts
// Site statistics may name a player only when they are a known adult who isn't protected. Children, people of
// unknown age and protected members are never named, in what is stored or in what is shown.

import type { Db } from "mongodb";
import { isProtected } from "@/lib/members/protection";
import { isUnder18 } from "@/lib/follows/follows";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const canNamePlayer = (m: Doc | null | undefined): boolean => !!m && !isProtected(m) && !isUnder18(m.personalInfo?.dateOfBirth);

/** Which of these members may be named. */
export async function namablePlayerIds(db: Db, memberIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(memberIds.filter(Boolean))];
  if (!ids.length) return new Set();
  const rows = (await db.collection("members").find({ memberId: { $in: ids } }, { projection: { memberId: 1, personalInfo: 1, "privacy.protected": 1 } }).toArray()) as Doc[];
  return new Set(rows.filter(canNamePlayer).map((m) => String(m.memberId)));
}
