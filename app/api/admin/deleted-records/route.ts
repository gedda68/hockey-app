// GET /api/admin/deleted-records?collection=&limit=
// Lists records removed through archiveDelete (newest first), so a deletion can be traced and undone.
// Platform administrators only.

import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { requirePermission } from "@/lib/auth/middleware";
import { DELETED_COLLECTION } from "@/lib/audit/archiveDelete";

export async function GET(request: NextRequest) {
  const { response } = await requirePermission(request, "system.manage");
  if (response) return response;
  const sp = new URL(request.url).searchParams;
  const limit = Math.min(Math.max(parseInt(sp.get("limit") ?? "100", 10) || 100, 1), 500);
  const filter: Record<string, unknown> = {};
  const collection = sp.get("collection")?.trim();
  if (collection) filter.collection = collection;
  if (sp.get("restored") === "false") filter.restoredAt = null;

  const db = await getDatabase();
  const rows = await db.collection(DELETED_COLLECTION).find(filter).sort({ deletedAt: -1 }).limit(limit).toArray();
  return NextResponse.json(rows.map((r) => ({ ...r, _id: String(r._id) })));
}
