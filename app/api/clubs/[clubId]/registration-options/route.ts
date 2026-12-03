// GET /api/clubs/{clubId}/registration-options   public: what a new member can join as, and the fees, with no invite link.
import { NextRequest, NextResponse } from "next/server";
import clientPromise, { getDatabaseName } from "@/lib/mongodb";
import { loadOpenRegistration } from "@/lib/registration/openRegistration";
import { rateLimitResponse } from "@/lib/rateLimit";

export async function GET(request: NextRequest, { params }: { params: Promise<{ clubId: string }> }) {
  const limited = rateLimitResponse(request, "registration-options");
  if (limited) return limited;
  const { clubId } = await params;
  const r = await loadOpenRegistration((await clientPromise).db(getDatabaseName()), clubId);
  if (!r.ok) return NextResponse.json({ valid: false, reason: r.error }, { status: r.status });
  return NextResponse.json({ valid: true, tokenId: "", clubId: r.clubId, clubName: r.clubName, clubSlug: r.clubSlug, seasonYear: r.seasonYear, roleOptions: r.roleOptions });
}
