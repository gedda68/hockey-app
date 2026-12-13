// GET /api/admin/privacy-requests/[id]/export
// A copy of a person's information for an access request that was logged on their behalf. Only after identity is
// confirmed, and every download is written to the request's history and the change log.

import { auditedExport } from "@/lib/audit/auditedExport";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { guardHandler } from "@/lib/privacy/access";
import { buildExport } from "@/lib/privacy/service";
import { REQUESTS } from "@/lib/privacy/store";
import { isOpen } from "@/lib/privacy/rules";

async function GET_handler(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  const { id } = await params;
  const db = (await clientPromise).db(dbName());
  const r = await db.collection(REQUESTS).findOne({ requestId: id });
  if (!r) return NextResponse.json({ error: "Request not found" }, { status: 404 });
  const denied = await guardHandler(session, { clubId: r.clubId });
  if (denied || !session) return denied ?? NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (r.type !== "access") return NextResponse.json({ error: "This is not an access request" }, { status: 409 });
  if (!r.identityVerified) return NextResponse.json({ error: "Confirm who is asking before releasing their information" }, { status: 409 });
  if (!isOpen(String(r.status))) return NextResponse.json({ error: "This request is already closed" }, { status: 409 });
  const me = await resolveSessionMemberId(db, session);
  if (me && me === r.subjectMemberId) return NextResponse.json({ error: "Use My privacy to download your own information" }, { status: 403 });

  const bundle = await buildExport(db, String(r.subjectMemberId));
  const at = new Date().toISOString();
  await db.collection(REQUESTS).updateOne({ requestId: id }, { $push: { steps: { action: "export_downloaded", by: session.userId, byName: session.name, at, note: `${bundle.sections.length} sections, ${bundle.withheld.length} withheld` } }, $set: { updatedAt: at } } as never);
  await logPlatformAudit({ userId: session.userId, userEmail: session.email, category: "change", action: "privacy.export", resourceType: "member", resourceId: String(r.subjectMemberId), summary: "Administrator downloaded a member's information for an access request", metadata: { requestId: id } });
  return new NextResponse(JSON.stringify(bundle, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="information-${String(r.subjectMemberId).replace(/[^\w-]/g, "")}-${at.slice(0, 10)}.json"`, "Cache-Control": "no-store" },
  });
}

export const GET = auditedExport(GET_handler, { report: "privacy-request-export", label: "Privacy access request export", level: "sensitive" });
