// GET /api/public/match-centre/[fixtureId]/ics — one match as a calendar file (Apple, Google and Outlook import it).
// Same visibility as the public match centre: a match that isn't public isn't found here either.

import { NextRequest, NextResponse } from "next/server";
import { getPublicMatchCentreById } from "@/lib/data/matches";
import { getPublicTenantFromRequest } from "@/lib/tenant/requestTenant";
import { matchCalendarFile, matchFileName } from "@/lib/calendar/matchEntry";

export async function GET(request: NextRequest, { params }: { params: Promise<{ fixtureId: string }> }) {
  try {
    const id = ((await params).fixtureId ?? "").trim();
    if (!id) return NextResponse.json({ error: "fixtureId required" }, { status: 400 });
    const tenant = await getPublicTenantFromRequest(request);
    const centre = await getPublicMatchCentreById(id, tenant);
    if (!centre) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const body = matchCalendarFile(centre.match, {
      venue: [centre.venue.name, centre.venue.addressLine].filter(Boolean).join(", ") || null,
      url: `${request.nextUrl.origin}/competitions/matches/${encodeURIComponent(id)}`,
    });
    if (!body) return NextResponse.json({ error: "This match has no start time yet" }, { status: 404 });
    return new NextResponse(body, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${matchFileName(id)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("GET /api/public/match-centre/[fixtureId]/ics:", e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
