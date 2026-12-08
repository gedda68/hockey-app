// GET /api/public/ladder?seasonCompetitionId=…  → the ladder with club logos, for the portal's Ladder card (public, read-only).

import { NextRequest, NextResponse } from "next/server";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { getLiveStandingsDivision } from "@/lib/data/liveStandings";
import { getPublicTenantFromRequest } from "@/lib/tenant/requestTenant";
import { seasonCompetitionVisibleForPortalTenant } from "@/lib/tenant/seasonCompetitionTenantGate";

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("seasonCompetitionId")?.trim() ?? "";
  if (!id) return NextResponse.json({ error: "seasonCompetitionId is required" }, { status: 400 });
  try {
    const db = (await clientPromise).db(dbName());
    const sc = await db.collection("season_competitions").findOne({ seasonCompetitionId: id }, { projection: { owningAssociationId: 1 } });
    if (!sc) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const tenant = await getPublicTenantFromRequest(request);
    if (!(await seasonCompetitionVisibleForPortalTenant(db, String(sc.owningAssociationId ?? ""), tenant))) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const division = await getLiveStandingsDivision(id);
    const rows = (division?.teams ?? []).slice(0, 12).map((t) => ({ pos: t.pos, name: t.club, icon: t.icon ?? null, p: t.p ?? 0, pts: t.pts ?? 0 }));
    return NextResponse.json({ seasonCompetitionId: id, rows }, { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" } });
  } catch (e) {
    console.error("GET /api/public/ladder", e);
    return NextResponse.json({ error: "Couldn't load the ladder" }, { status: 500 });
  }
}
