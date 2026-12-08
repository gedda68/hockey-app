// Server helpers for the website admin APIs. Clubs and associations share one editor and one page store; the owner
// is chosen with `ownerType` ("club" by default).

import { NextRequest, NextResponse } from "next/server";
import type { Db } from "mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import type { SiteOwnerType } from "@/lib/public/clubSiteMenu";

export const asOwnerType = (v: unknown): SiteOwnerType => (v === "association" ? "association" : "club");

/**
 * Signed-in user may change this organisation's website: the organisation's `settings` permission plus access to that
 * club or association. `clubId` in the result is the owner's id whichever kind it is (pages are stored under it).
 */
export async function authorizeClubSite(request: NextRequest, key: string, ownerType: SiteOwnerType = "club") {
  const { user, response } = await requirePermission(request, ownerType === "association" ? "association.settings" : "club.settings");
  if (response) return { response } as const;
  const db: Db = (await clientPromise).db(dbName());
  const k = key.trim();
  if (ownerType === "association") {
    const assoc = k ? await db.collection("associations").findOne({ associationId: k }) : null;
    if (!assoc) return { response: NextResponse.json({ error: "Association not found" }, { status: 404 }) } as const;
    const associationId = String(assoc.associationId);
    const { response: scope } = await requireResourceAccess(request, "association", associationId);
    if (scope) return { response: scope } as const;
    return { db, club: assoc, clubId: associationId, user, ownerType, ownerCollection: "associations", ownerKey: { associationId } } as const;
  }
  const club = k ? await db.collection("clubs").findOne({ $or: [{ id: k }, { slug: k }] }) : null;
  if (!club) return { response: NextResponse.json({ error: "Club not found" }, { status: 404 }) } as const;
  const clubId = String(club.id);
  const { response: scope } = await requireResourceAccess(request, "club", clubId);
  if (scope) return { response: scope } as const;
  return { db, club, clubId, user, ownerType, ownerCollection: "clubs", ownerKey: { id: clubId } } as const;
}
