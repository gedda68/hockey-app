// /api/member/privacy
//   GET   your own privacy requests
//   POST  { type, details? } make a request about your own information
// A copy of your data and "stop marketing" are done straight away. Corrections and restrictions go to your club
// or association; erasure also needs an administrator to confirm who is asking, then a second one to approve.

import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { applyObjection } from "@/lib/privacy/effects";
import { buildRequest, notifySubject, publicView, REQUESTS } from "@/lib/privacy/store";
import { isOpen, validateNew, type RequestType } from "@/lib/privacy/rules";

const MAX_OPEN = 5;

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  const memberId = await resolveSessionMemberId(db, session);
  if (!memberId) return NextResponse.json({ requests: [] });
  const rows = await db.collection(REQUESTS).find({ subjectMemberId: memberId }).sort({ createdAt: -1 }).limit(50).toArray();
  return NextResponse.json({ requests: rows.map(publicView) });
}

async function POST_handler(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { type?: string; details?: string };
  const db = (await clientPromise).db(dbName());
  const memberId = await resolveSessionMemberId(db, session);
  if (!memberId) return NextResponse.json({ error: "Your login isn't linked to a member record, so ask your club to log the request for you." }, { status: 409 });

  const problems = validateNew({ type: body.type, subjectMemberId: memberId, requesterRelation: "self", channel: "portal", details: body.details });
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
  if (body.type === "access") return NextResponse.json({ error: "Use the download button to get a copy of your information." }, { status: 400 });

  const col = db.collection(REQUESTS);
  const open = (await col.find({ subjectMemberId: memberId }).toArray()).filter((r) => isOpen(String(r.status)));
  if (open.length >= MAX_OPEN) return NextResponse.json({ error: "You have several requests open already. Wait for those to finish or withdraw one." }, { status: 429 });
  if (open.some((r) => r.type === body.type)) return NextResponse.json({ error: "You already have an open request of this kind." }, { status: 409 });

  const member = await db.collection("members").findOne({ memberId }, { projection: { clubId: 1, associationId: 1, personalInfo: 1, "membership.associationId": 1 } });
  const name = `${member?.personalInfo?.firstName ?? ""} ${member?.personalInfo?.lastName ?? ""}`.trim() || session.name;
  const type = body.type as RequestType;
  // Signed in is enough to act on marketing, a correction or a pause. Erasure is irreversible, so a person still checks who is asking.
  const verified = type !== "erasure";
  const req = buildRequest({
    type, subjectMemberId: memberId, subjectName: name, clubId: member?.clubId, associationId: member?.associationId ?? member?.membership?.associationId,
    requesterRelation: "self", requesterUserId: session.userId, requesterName: name, channel: "portal", details: body.details,
    selfService: true, identityVerified: verified, identityMethod: verified ? "signed_in" : undefined, actor: { userId: session.userId, name: session.name },
  });

  if (type === "objection") {
    await applyObjection(db, memberId, req.requestId);
    req.status = "completed";
    req.completedAt = new Date().toISOString();
    req.steps.push({ action: "complete", by: "system", at: req.completedAt, note: "Marketing and optional messages switched off" });
  }
  await col.insertOne({ ...req });
  await notifySubject(db, req, type === "objection" ? "completed" : "received");
  return NextResponse.json({ request: publicView(req) }, { status: 201 });
}

export const POST = auditedRoute(POST_handler);
