// GET /api/admin/associations/[associationId]/player-clashes?days=14
// Players down for two teams on matches that overlap or fall on the same day, in the next N days.

import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { clubIdsUnder } from "@/lib/members/mergeDuplicates";
import { loadPlayerClashes } from "@/lib/draw/playerClashService";

type Params = { params: Promise<{ associationId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("members", "GET");
  if (areaDenied) return areaDenied;
  const { associationId } = await params;
  const { response } = await requirePermission(request, "member.view");
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const days = Math.min(60, Math.max(1, Number(new URL(request.url).searchParams.get("days")) || 14));
  const db = (await clientPromise).db(dbName());
  const now = Date.now();
  const clashes = await loadPlayerClashes(db, { clubIds: await clubIdsUnder(db, associationId), fromMs: now - 3600_000, toMs: now + days * 86400_000 });
  return NextResponse.json({ days, clashes });
}
