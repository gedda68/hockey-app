// Server helpers for the club-website admin APIs.

import { NextRequest, NextResponse } from "next/server";
import type { Db } from "mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";

/** Signed-in user may change this club's website: club.settings permission plus access to that club. */
export async function authorizeClubSite(request: NextRequest, clubKey: string) {
  const { user, response } = await requirePermission(request, "club.settings");
  if (response) return { response } as const;
  const db: Db = (await clientPromise).db(dbName());
  const key = clubKey.trim();
  const club = key ? await db.collection("clubs").findOne({ $or: [{ id: key }, { slug: key }] }) : null;
  if (!club) return { response: NextResponse.json({ error: "Club not found" }, { status: 404 }) } as const;
  const clubId = String(club.id);
  const { response: scope } = await requireResourceAccess(request, "club", clubId);
  if (scope) return { response: scope } as const;
  return { db, club, clubId, user } as const;
}
