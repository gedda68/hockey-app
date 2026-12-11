// GET /api/public/live/[fixtureId]?since=<eventId>
// The live feed for one match: score, game minute and latest events. Public, tenant-gated, short cache.
// Used by the live match page, the stream overlay and anything else that wants to follow a match.

import { NextRequest, NextResponse } from "next/server";
import { getPublicMatchCentreById } from "@/lib/data/matches";
import { getPublicTenantFromRequest } from "@/lib/tenant/requestTenant";
import { buildLiveFeed } from "@/lib/public/liveFeed";

export async function GET(request: NextRequest, { params }: { params: Promise<{ fixtureId: string }> }) {
  try {
    const { fixtureId } = await params;
    const id = fixtureId?.trim() ?? "";
    if (!id) return NextResponse.json({ error: "fixtureId required" }, { status: 400 });

    const tenant = await getPublicTenantFromRequest(request);
    const centre = await getPublicMatchCentreById(id, tenant);
    if (!centre) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const since = request.nextUrl.searchParams.get("since");
    return NextResponse.json(buildLiveFeed(centre, { since }), {
      // Browsers and overlays poll every few seconds; a tiny shared cache absorbs a crowd.
      headers: { "Cache-Control": "public, s-maxage=3, stale-while-revalidate=5", "Access-Control-Allow-Origin": "*" },
    });
  } catch (e) {
    console.error("GET /api/public/live/[fixtureId]:", e);
    return NextResponse.json({ error: "Failed to load live feed" }, { status: 500 });
  }
}
