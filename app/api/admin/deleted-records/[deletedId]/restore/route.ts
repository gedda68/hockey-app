// POST /api/admin/deleted-records/[deletedId]/restore
// Puts a record removed through archiveDelete back where it came from. Platform administrators only.

import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth/middleware";
import { restoreDeleted } from "@/lib/audit/archiveDelete";

export async function POST(request: NextRequest, { params }: { params: Promise<{ deletedId: string }> }) {
  const { response, user } = await requirePermission(request, "system.manage");
  if (response) return response;
  const { deletedId } = await params;
  const r = await restoreDeleted(deletedId, { userId: user.userId, email: user.email });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.error === "No such deleted record" ? 404 : 409 });
  return NextResponse.json({ success: true });
}
