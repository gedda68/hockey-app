// GET /api/public/clubs/[clubId]/live → the club's games in progress (public scores, no personal data).
import { NextResponse } from "next/server";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { resolveSiteClub } from "@/lib/public/clubSite";
import { loadClubLive } from "@/lib/public/clubLive";

export async function GET(_req: Request, { params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const db = (await clientPromise).db(dbName());
  const club = await resolveSiteClub(db, clubId);
  if (!club) return NextResponse.json({ live: [] }, { status: 404 });
  const live = await loadClubLive(db, club).catch(() => []);
  return NextResponse.json({ live }, { headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" } });
}
