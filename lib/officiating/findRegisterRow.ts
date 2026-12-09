// lib/officiating/findRegisterRow.ts
// An official's register entry: the host association's own first, otherwise the one from the association they belong
// to, so guest umpires resolve (name, club, availability, credentials) like anyone else.

import type { Db } from "mongodb";

const REGISTER_COL = "association_official_register";

export async function findRegisterRow(db: Db, hostAssociationId: string, umpireId: string): Promise<Record<string, unknown> | null> {
  const who = { isActive: { $ne: false }, $or: [{ memberId: umpireId }, { umpireNumber: umpireId }] };
  const own = await db.collection(REGISTER_COL).findOne({ associationId: hostAssociationId, ...who });
  if (own) return own as Record<string, unknown>;
  return (await db.collection(REGISTER_COL).findOne(who)) as Record<string, unknown> | null;
}
