// lib/auth/resourceAccessDb.ts
// DB-backed scope checks (e.g. association admin → clubs under that association).

import clientPromise, { getDatabaseName } from "@/lib/mongodb";
import type { SessionData } from "@/lib/auth/session";
import { sessionCoversOrg } from "@/lib/access/orgScope";

export async function userCanAccessAssociationResource(
  session: SessionData | null,
  associationId: string,
): Promise<boolean> {
  return sessionCoversOrg(session, { type: "association", id: associationId });
}

export async function userCanAccessClubResource(
  session: SessionData | null,
  clubIdOrSlug: string,
): Promise<boolean> {
  if (!session) return false;
  if (sessionCoversOrg(session, { type: "club", id: clubIdOrSlug })) return true;
  // An association administrator covers the clubs that belong to their association.
  if (session.associationId || session.scopedRoles?.length) {
    const client = await clientPromise;
    const db = client.db(getDatabaseName());
    const club = await db.collection("clubs").findOne({ $or: [{ slug: clubIdOrSlug }, { id: clubIdOrSlug }] });
    const parent = club?.parentAssociationId ?? club?.associationId ?? null;
    return sessionCoversOrg(session, { type: "club", id: clubIdOrSlug }, parent ? String(parent) : null);
  }
  return false;
}
