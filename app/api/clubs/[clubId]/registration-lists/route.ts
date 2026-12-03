// GET /api/clubs/{clubId}/registration-lists   public: the club's drop-down options (only those switched on) for member forms.
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { rateLimitResponse } from "@/lib/rateLimit";
import { activeLists } from "@/lib/registration/clubLists";

export async function GET(request: NextRequest, { params }: { params: Promise<{ clubId: string }> }) {
  const limited = rateLimitResponse(request, "registration-lists");
  if (limited) return limited;
  const key = decodeURIComponent((await params).clubId).trim();
  const db = await getDatabase();
  const club = (await db.collection("clubs").findOne({ $or: [{ id: key }, { slug: key }] }, { projection: { id: 1 } })) as { id?: string } | null;
  if (!club?.id) return NextResponse.json({ error: "Club not found" }, { status: 404 });
  return NextResponse.json({ clubId: club.id, lists: await activeLists(db, club.id) });
}
