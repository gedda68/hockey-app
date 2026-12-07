// /api/admin/privacy-requests
//   GET   the queue of privacy requests you may handle (?status=open|closed|all, ?type=)
//   POST  log a request that arrived another way (email, phone, in person, post, or a parent asking for a child)
// The 30-day clock starts when the request was received, not when it was logged, so a received date up to 60 days
// back can be entered.

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { userCanAccessClubResource } from "@/lib/auth/resourceAccessDb";
import { onlyAccessibleClubs } from "@/lib/nominations/listScope";
import { guardHandler } from "@/lib/privacy/access";
import { buildRequest, notifySubject, REQUESTS } from "@/lib/privacy/store";
import { CHANNELS, HANDLER_ROLES, clock, isOpen, validateNew, type Channel, type Relation, type RequestType } from "@/lib/privacy/rules";

const MAX_BACKDATE_DAYS = 60;

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!(HANDLER_ROLES as readonly string[]).includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const sp = new URL(request.url).searchParams;
  const status = sp.get("status") ?? "open";
  const type = sp.get("type");
  const db = (await clientPromise).db(dbName());
  let rows = await db.collection(REQUESTS).find(type ? { type } : {}).sort({ dueAt: 1 }).limit(500).toArray();
  if (session.role !== "super-admin") rows = await onlyAccessibleClubs(rows, (id) => userCanAccessClubResource(session, id));
  if (status === "open") rows = rows.filter((r) => isOpen(String(r.status)));
  else if (status === "closed") rows = rows.filter((r) => !isOpen(String(r.status)));
  const now = new Date();
  return NextResponse.json({
    requests: rows.map((r) => { const { _id, plan, ...rest } = r; void _id; void plan; return { ...rest, clock: clock(r as never, now), hasPlan: !!plan }; }),
  });
}

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("incidents", "POST");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const str = (k: string) => (typeof body[k] === "string" ? (body[k] as string).trim() : "");
  const relation = (str("requesterRelation") || "self") as Relation;
  const channel = (str("channel") || "email") as Channel;

  const problems = validateNew({ type: str("type"), subjectMemberId: str("subjectMemberId"), requesterRelation: relation, channel, details: str("details") });
  if (channel === "portal") problems.push("Portal requests are made by the member themselves");
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });

  const db = (await clientPromise).db(dbName());
  const member = await db.collection("members").findOne({ memberId: str("subjectMemberId") }, { projection: { clubId: 1, associationId: 1, personalInfo: 1, "membership.associationId": 1 } });
  if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  const denied = await guardHandler(session, { clubId: member.clubId });
  if (denied) return denied;

  let receivedAt: string | undefined;
  if (str("receivedAt")) {
    const t = Date.parse(str("receivedAt"));
    const now = Date.now();
    if (!Number.isFinite(t) || t > now + 3_600_000) return NextResponse.json({ error: "The received date isn't valid" }, { status: 400 });
    if (now - t > MAX_BACKDATE_DAYS * 86_400_000) return NextResponse.json({ error: `A request received more than ${MAX_BACKDATE_DAYS} days ago can't be logged here. Tell a platform administrator.` }, { status: 400 });
    receivedAt = new Date(t).toISOString();
  }

  const name = `${member.personalInfo?.firstName ?? ""} ${member.personalInfo?.lastName ?? ""}`.trim();
  const req = buildRequest({
    type: str("type") as RequestType, subjectMemberId: str("subjectMemberId"), subjectName: name, clubId: member.clubId, associationId: member.associationId ?? member.membership?.associationId,
    requesterRelation: relation, requesterName: str("requesterName") || undefined, channel: (CHANNELS as readonly string[]).includes(channel) ? channel : "email", details: str("details"), receivedAt,
    actor: { userId: session.userId, name: session.name },
  });
  await db.collection(REQUESTS).insertOne({ ...req });
  await notifySubject(db, req, "received");
  return NextResponse.json({ request: req }, { status: 201 });
}

export const POST = auditedRoute(POST_handler);
