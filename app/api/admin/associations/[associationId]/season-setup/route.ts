// GET /api/admin/associations/[associationId]/season-setup?seasonCompetitionId=
// The setup checklist for each of the association's open season competitions (or one of them).
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { getDatabase } from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { loadSetupViews } from "@/lib/competitions/setupFacts";

type Params = { params: Promise<{ associationId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const denied = await areaGuard("competitions", "GET");
  if (denied) return denied;
  const { response } = await requireAnyPermission(request, ["competitions.manage", "competitions.fixtures"]);
  if (response) return response;
  const { associationId } = await params;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const only = request.nextUrl.searchParams.get("seasonCompetitionId")?.trim() || undefined;
  const competitions = await loadSetupViews(await getDatabase(), associationId, only);
  return NextResponse.json({ associationId, competitions });
}
