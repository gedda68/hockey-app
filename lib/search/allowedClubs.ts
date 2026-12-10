// lib/search/allowedClubs.ts — which clubs a public search (or a profile opened from one) may look at.
// Shared by the search and the person profile so both stay inside the same club or association.
import type { Db } from "mongodb";
import type { NextRequest } from "next/server";
import { getPublicTenantFromRequest } from "@/lib/tenant/requestTenant";
import type { PublicTenantPayload } from "@/lib/tenant/portalHost";

/** null = no restriction (the apex site, or "Everywhere"). An empty list means nothing is visible. */
export async function allowedClubIdsFor(db: Db, request: NextRequest, params: URLSearchParams): Promise<string[] | null> {
  const everywhere = params.get("all") === "1";
  if (everywhere) return null;
  let tenant: PublicTenantPayload | null = await getPublicTenantFromRequest(request);
  const assocParam = String(params.get("assoc") ?? "").trim().slice(0, 80);
  if (assocParam) {
    const a = await db.collection("associations").findOne({ $or: [{ associationId: assocParam }, { slug: assocParam }] }, { projection: { associationId: 1 } });
    if (!a?.associationId) return [];
    tenant = { kind: "association", id: String(a.associationId) } as PublicTenantPayload;
  }
  let allowed: string[] | null;
  if (!tenant) allowed = null;
  else if (tenant.kind === "club") allowed = [tenant.id];
  else {
    const rows = await db.collection("clubs").find({ active: true, $or: [{ associationId: tenant.id }, { parentAssociationId: tenant.id }] }, { projection: { id: 1 } }).toArray();
    allowed = rows.map((r) => (typeof r.id === "string" ? r.id : "")).filter(Boolean);
  }
  const clubParam = String(params.get("club") ?? "").trim().slice(0, 80);
  if (clubParam) {
    const c = await db.collection("clubs").findOne({ active: true, $or: [{ id: clubParam }, { slug: clubParam }] }, { projection: { id: 1 } });
    const cid = c ? String(c.id ?? "") : "";
    if (!cid || (allowed && !allowed.includes(cid))) return [];
    return [cid];
  }
  return allowed;
}
