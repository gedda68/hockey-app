// POST /api/admin/suspensions  { memberId, appliesTo: ["playing"|"officiating"|"coaching"], from, to?, reason, decisionRef? }
// GET  /api/admin/suspensions  ?memberId=&status=
//
// Imposed by the association's administrators. The reason is kept with the decision; clubs and selectors
// see only that the person is suspended, for what, and until when.

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { DECIDER_ROLES } from "@/lib/nominations/decisionScope";
import { IMPOSER_ROLES, inForce, validateImpose, type SuspensionLike } from "@/lib/suspensions/rules";
import { notifyMember } from "@/lib/exemptions/notify";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("incidents", "POST");
  if (areaDenied) return areaDenied;

  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!(IMPOSER_ROLES as readonly string[]).includes(session.role)) return NextResponse.json({ error: "Only association administrators record suspensions" }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as { memberId?: string; appliesTo?: string[]; from?: string; to?: string; reason?: string; decisionRef?: string; associationId?: string };
  const problems = validateImpose(body);
  if (problems.length) return NextResponse.json({ error: problems.join(". "), problems }, { status: 422 });

  const db = (await clientPromise).db(dbName());
  const member = await db.collection("members").findOne({ memberId: body.memberId });
  if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  if (body.memberId === session.memberId || body.memberId === session.userId) return NextResponse.json({ error: "You can't suspend yourself" }, { status: 403 });

  const clubId = String(member.membership?.clubId ?? member.clubId ?? "");
  const club = clubId ? await db.collection("clubs").findOne({ $or: [{ id: clubId }, { slug: clubId }] }) : null;
  const associationId = String(club?.parentAssociationId ?? (session.role === "super-admin" ? body.associationId ?? "" : session.associationId ?? ""));
  if (!associationId) return NextResponse.json({ error: "No association found to own this suspension" }, { status: 409 });
  if (session.role !== "super-admin") {
    const g = await assertScopeMatch(session, "association", associationId);
    if (g) return g;
  }

  const now = new Date().toISOString();
  const doc = {
    suspensionId: `sus-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    memberId: String(body.memberId), memberName: `${member.personalInfo?.firstName ?? ""} ${member.personalInfo?.lastName ?? ""}`.trim(),
    clubId, associationId,
    appliesTo: (body.appliesTo ?? []).filter((a) => ["playing", "officiating", "coaching"].includes(a)),
    from: String(body.from), ...(body.to ? { to: body.to } : {}),
    reason: String(body.reason).trim(), ...(body.decisionRef?.trim() ? { decisionRef: body.decisionRef.trim() } : {}),
    status: "active", steps: [{ action: "impose", by: session.userId, byName: session.name, at: now, reason: String(body.reason).trim() }],
    imposedBy: session.userId, createdAt: now, updatedAt: now,
  };
  await db.collection("member_suspensions").insertOne(doc);
  await notifyMember(db, doc.memberId, { key: `sus:${doc.suspensionId}`, title: "Suspension recorded", message: `A suspension from ${doc.appliesTo.join(", ")} has been recorded${doc.to ? ` until ${doc.to.slice(0, 10)}` : ""}.`, clubId });
  return NextResponse.json({ ...doc, _id: undefined }, { status: 201 });
}

async function GET_handler(request: NextRequest) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const url = new URL(request.url);
  const q: Doc = {};
  for (const k of ["memberId", "status"]) { const v = url.searchParams.get(k); if (v) q[k] = v; }

  const own = [{ memberId: session.memberId ?? "-" }, { memberId: session.userId }];
  const scope: Doc[] = [...own];
  const staff = (DECIDER_ROLES as readonly string[]).includes(session.role);
  if (session.role === "super-admin") scope.length = 0;
  else if (staff) {
    if (session.associationId) scope.push({ associationId: session.associationId });
    if (session.clubId) scope.push({ clubId: session.clubId });
  }
  const db = (await clientPromise).db(dbName());
  const rows = (await db.collection("member_suspensions").find(scope.length ? { ...q, $or: scope } : q).sort({ createdAt: -1 }).limit(300).toArray()) as Doc[];
  const now = new Date();
  const out = rows.map((s) => {
    const full = (IMPOSER_ROLES as readonly string[]).includes(session.role) || s.memberId === session.memberId || s.memberId === session.userId;
    const summary = { suspensionId: s.suspensionId, memberId: s.memberId, memberName: s.memberName, appliesTo: s.appliesTo, from: s.from, to: s.to, status: s.status, inForce: inForce(s as unknown as SuspensionLike, now) };
    return full ? { ...s, _id: undefined, inForce: summary.inForce } : summary;
  });
  return NextResponse.json({ suspensions: out, total: out.length });
}

export const POST = auditedRoute(POST_handler);
export const GET = GET_handler;
