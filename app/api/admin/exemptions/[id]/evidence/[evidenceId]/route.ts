// GET /api/admin/exemptions/[id]/evidence/[evidenceId]
// The only way to read evidence. Allowed for the person who asked and for reviewers of that request; every
// view by anyone else is recorded on the file and in the audit trail.

import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { reviewerGuard, isRequester } from "@/lib/exemptions/access";

type Params = { params: Promise<{ id: string; evidenceId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { id, evidenceId } = await params;
  const db = (await clientPromise).db(dbName());
  const ex = await db.collection("selection_exemptions").findOne({ exemptionId: id });
  if (!ex) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const own = isRequester(session, ex);
  if (!own) {
    const denied = await reviewerGuard(session, ex);
    if (denied) return denied;
  }
  const file = await db.collection("exemption_evidence").findOne({ exemptionId: id, evidenceId });
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (!own) {
    const at = new Date().toISOString();
    await db.collection("exemption_evidence").updateOne({ evidenceId }, { $push: { views: { by: session.userId, byName: session.name, role: session.role, at } as never } });
    await logPlatformAudit({
      userId: session.userId, userEmail: session.email, category: "change", action: "exemption.evidence.view",
      resourceType: "exemption_evidence", resourceId: evidenceId, summary: `Viewed evidence for exemption ${id}`,
      scope: ex.scopeType === "association" ? { associationId: ex.scopeId } : { clubId: ex.scopeId },
      actorScope: { role: session.role, associationId: session.associationId ?? undefined, clubId: session.clubId ?? undefined },
    });
  }
  const data = (file.data as { buffer: Uint8Array }).buffer;
  return new NextResponse(Buffer.from(data), {
    headers: {
      "Content-Type": String(file.mime),
      "Content-Disposition": `inline; filename="${String(file.name).replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
    },
  });
}
