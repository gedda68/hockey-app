// GET /api/admin/credentials/[id]/evidence/[evidenceId]
// The only way to read evidence. Allowed for the credential holder and for reviewers of that credential; every
// view by anyone else is recorded on the file and in the audit trail.

import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { verifierGuard, isOwner } from "@/lib/credentials/access";

type Params = { params: Promise<{ id: string; evidenceId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { id, evidenceId } = await params;
  const db = (await clientPromise).db(dbName());
  const ex = await db.collection("member_credentials").findOne({ credentialId: id });
  if (!ex) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const own = isOwner(session, ex);
  if (!own) {
    const denied = await verifierGuard(session, ex);
    if (denied) return denied;
  }
  const file = await db.collection("credential_evidence").findOne({ credentialId: id, evidenceId });
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (!own) {
    const at = new Date().toISOString();
    await db.collection("credential_evidence").updateOne({ evidenceId }, { $push: { views: { by: session.userId, byName: session.name, role: session.role, at } as never } });
    await logPlatformAudit({
      userId: session.userId, userEmail: session.email, category: "change", action: "credential.evidence.view",
      resourceType: "credential_evidence", resourceId: evidenceId, summary: `Viewed evidence for credential ${id}`,
      scope: { associationId: ex.associationId },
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
