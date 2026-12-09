// lib/public/ambientScope.ts
// Which association the current public request belongs to, so listings show only that association's data.
// On an association portal that is the association itself; on a club portal it is the club's parent association;
// on the main site (no portal) it is null, meaning no restriction. Outside a request it is null too.

import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { loadPublicTenantFromIncomingHost } from "@/lib/tenant/serverTenant";

export async function ambientAssociationId(): Promise<string | null> {
  try {
    const tenant = await loadPublicTenantFromIncomingHost();
    if (!tenant) return null;
    if (tenant.kind === "association") return tenant.id;
    const db = (await clientPromise).db(dbName());
    const club = await db.collection("clubs").findOne({ $or: [{ id: tenant.id }, { clubId: tenant.id }] }, { projection: { associationId: 1, parentAssociationId: 1 } });
    return String(club?.associationId || club?.parentAssociationId || "") || null;
  } catch {
    return null;
  }
}

/** True when a record owned by `ownerAssociationId` may be shown on this site (always true on the main site). */
export async function visibleOnThisSite(ownerAssociationId: unknown): Promise<boolean> {
  const here = await ambientAssociationId();
  if (!here) return true;
  return String(ownerAssociationId ?? "").trim() === here;
}
