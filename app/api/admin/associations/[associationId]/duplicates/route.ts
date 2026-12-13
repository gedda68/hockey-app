// GET /api/admin/associations/[associationId]/duplicates
// People in this association's clubs who look like the same person, and recent merges that can still be undone.

import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { clubIdsUnder, findCandidates, recentMerges, UNDO_DAYS } from "@/lib/members/mergeDuplicates";

type Params = { params: Promise<{ associationId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("members", "GET");
  if (areaDenied) return areaDenied;
  const { associationId } = await params;
  const { response } = await requirePermission(request, "member.view");
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const db = (await clientPromise).db(dbName());
  const clubIds = await clubIdsUnder(db, associationId);
  const [candidates, merges] = await Promise.all([findCandidates(db, clubIds), recentMerges(db, clubIds)]);
  return NextResponse.json({ candidates, merges, undoDays: UNDO_DAYS });
}
