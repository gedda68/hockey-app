// GET /api/admin/associations/[associationId]/mentor-reports?umpireId=
// Handed-in mentor reports for the association, with each umpire's average rating.

import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requireAuth, requireResourceAccess } from "@/lib/auth/middleware";
import { canPreviewUmpirePayments } from "@/lib/auth/umpirePaymentAccess";
import { MENTOR_REPORTS_COLLECTION, averageRating } from "@/lib/officiating/mentorReport";

type Params = { params: Promise<{ associationId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("reports", "GET");
  if (areaDenied) return areaDenied;
  const { user, response } = await requireAuth(request);
  if (response) return response;
  if (!canPreviewUmpirePayments(user)) return NextResponse.json({ error: "Forbidden - Insufficient permissions" }, { status: 403 });
  const { associationId } = await params;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;

  const db = (await clientPromise).db(dbName());
  const reports = await db.collection(MENTOR_REPORTS_COLLECTION).find({ owningAssociationId: associationId, status: "submitted" }, { projection: { _id: 0 } }).sort({ submittedAt: -1 }).limit(500).toArray();
  const by = new Map<string, { umpireId: string; name: string; ratings: number[] }>();
  for (const r of reports) {
    const k = String(r.umpireId);
    const e = by.get(k) ?? { umpireId: k, name: String(r.umpireName ?? k), ratings: [] };
    if (typeof r.rating === "number") e.ratings.push(r.rating);
    by.set(k, e);
  }
  const umpires = [...by.values()].map((e) => ({ umpireId: e.umpireId, name: e.name, reports: e.ratings.length, average: averageRating(e.ratings) })).sort((a, b) => a.name.localeCompare(b.name));
  return NextResponse.json({ associationId, umpires, reports });
}
