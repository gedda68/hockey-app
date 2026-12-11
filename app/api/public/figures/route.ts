// The season totals this club or association has chosen to show publicly. Counts only; small numbers are held back.
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { rateLimitResponse } from "@/lib/rateLimit";
import { getPublicTenantFromRequest } from "@/lib/tenant/requestTenant";
import { publicFigures } from "@/lib/insights/publicFigures";

export async function GET(request: NextRequest) {
  const limited = rateLimitResponse(request, "public-figures");
  if (limited) return limited;
  const tenant = await getPublicTenantFromRequest(request);
  if (!tenant || (tenant.kind !== "club" && tenant.kind !== "association")) return NextResponse.json({ figures: [] });
  const figures = await publicFigures(await getDatabase(), { type: tenant.kind, id: tenant.id });
  return NextResponse.json({ figures }, { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } });
}
