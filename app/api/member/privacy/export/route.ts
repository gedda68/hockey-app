// GET /api/member/privacy/export — a copy of everything we hold about you, as a JSON file. Done on the spot,
// and logged as a completed access request so there is a record of what was provided and when.

import { auditedExport } from "@/lib/audit/auditedExport";
import { dbName } from "@/lib/dbName";
import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { buildExport } from "@/lib/privacy/service";
import { buildRequest, REQUESTS } from "@/lib/privacy/store";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";

const MAX_PER_DAY = 5;

async function GET_handler() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  const memberId = await resolveSessionMemberId(db, session);
  if (!memberId) return NextResponse.json({ error: "Your login isn't linked to a member record, so ask your club to log the request for you." }, { status: 409 });

  const since = new Date(Date.now() - 86_400_000).toISOString();
  const recent = await db.collection(REQUESTS).countDocuments({ subjectMemberId: memberId, type: "access", selfService: true, createdAt: { $gte: since } });
  if (recent >= MAX_PER_DAY) return NextResponse.json({ error: "You've downloaded your information several times today. Try again tomorrow, or ask your club if you need something else." }, { status: 429 });

  const bundle = await buildExport(db, memberId);
  const now = new Date().toISOString();
  const member = await db.collection("members").findOne({ memberId }, { projection: { clubId: 1, associationId: 1 } });
  const req = buildRequest({
    type: "access", subjectMemberId: memberId, clubId: member?.clubId, associationId: member?.associationId, requesterRelation: "self", requesterUserId: session.userId,
    channel: "portal", selfService: true, identityVerified: true, identityMethod: "signed_in", actor: { userId: session.userId, name: session.name },
  });
  req.status = "completed";
  req.completedAt = now;
  req.steps.push({ action: "export_downloaded", by: session.userId, at: now, note: `${bundle.sections.length} sections, ${bundle.withheld.length} withheld` });
  await db.collection(REQUESTS).insertOne({ ...req });
  await logPlatformAudit({ userId: session.userId, userEmail: session.email, category: "change", action: "privacy.export", resourceType: "member", resourceId: memberId, summary: "Member downloaded a copy of their own information", metadata: { requestId: req.requestId } });

  return new NextResponse(JSON.stringify(bundle, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="my-information-${now.slice(0, 10)}.json"`, "Cache-Control": "no-store" },
  });
}

export const GET = auditedExport(GET_handler, { report: "my-information", label: "My information (own copy)", level: "sensitive" });
