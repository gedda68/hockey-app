// GET /api/public/person/:memberId?club=&assoc=&all=
// The public information about a person found in a search, grouped by role. Same scope rules as the search itself;
// 404 unless they are findable there (or have a published match appointment).
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { allowedClubIdsFor } from "@/lib/search/allowedClubs";
import { loadPersonPage } from "@/lib/people/personPage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ memberId: string }> }) {
  const { memberId } = await params;
  const db = (await clientPromise).db(dbName());
  const allowed = await allowedClubIdsFor(db, request, new URL(request.url).searchParams);
  const profile = await loadPersonPage(db, decodeURIComponent(memberId), allowed);
  if (!profile) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ profile });
}
