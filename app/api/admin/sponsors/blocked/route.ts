// GET /api/admin/sponsors/blocked?type=club|association&id=...
// Which kinds of sponsor an association above (or the association itself) keeps off its sponsor bars, so the sponsor
// editors can warn before someone adds one that will be hidden. Read-only; returns category names only.

import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { requireResourceAccess } from "@/lib/auth/middleware";
import { blockedFor } from "@/lib/sponsors/adRules";

export async function GET(request: NextRequest) {
  const sp = new URL(request.url).searchParams;
  const type = sp.get("type") === "association" ? "association" : "club";
  const id = String(sp.get("id") ?? "").trim();
  if (!id) return NextResponse.json({ blocked: [] });
  const scope = await requireResourceAccess(request, type, id);
  if (scope.response) return scope.response;

  const db = (await clientPromise).db(dbName());
  const docs = await db.collection("associations").find({}, { projection: { associationId: 1, parentAssociationId: 1, adRules: 1 } }).limit(5000).toArray();
  const byId = new Map(docs.map((a) => [String(a.associationId), a]));
  let start: string | undefined = type === "association" ? id : undefined;
  if (type === "club") {
    const club = await db.collection("clubs").findOne({ $or: [{ id }, { clubId: id }, { slug: id }] }, { projection: { parentAssociationId: 1 } });
    start = club?.parentAssociationId ? String(club.parentAssociationId) : undefined;
  }
  return NextResponse.json({ blocked: [...blockedFor(start, byId as never)] });
}
