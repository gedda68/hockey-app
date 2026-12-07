// /api/admin/privacy-retention
//   GET   members whose membership ended more than 7 years ago and who have not been de-identified
//   POST  { memberIds } start an erasure request for each (they then go through the normal plan and second-administrator approval)

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { userCanAccessClubResource } from "@/lib/auth/resourceAccessDb";
import { onlyAccessibleClubs } from "@/lib/nominations/listScope";
import { retentionCandidates } from "@/lib/privacy/retention";
import { buildRequest, REQUESTS } from "@/lib/privacy/store";
import { APPROVER_ROLES, ORG_INITIATED_DAYS } from "@/lib/privacy/rules";

const MAX_BATCH = 50;
const allowed = (role: string) => (APPROVER_ROLES as readonly string[]).includes(role);

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!allowed(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const db = (await clientPromise).db(dbName());
  let rows = await retentionCandidates(db);
  if (session.role !== "super-admin") rows = await onlyAccessibleClubs(rows, (id) => userCanAccessClubResource(session, id));
  return NextResponse.json({ candidates: rows });
}

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("incidents", "POST");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!allowed(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { memberIds?: unknown };
  const ids = Array.isArray(body.memberIds) ? [...new Set(body.memberIds.map(String))].slice(0, MAX_BATCH) : [];
  if (!ids.length) return NextResponse.json({ error: "Choose at least one person" }, { status: 400 });

  const db = (await clientPromise).db(dbName());
  let candidates = await retentionCandidates(db, { limit: 2000 });
  if (session.role !== "super-admin") candidates = await onlyAccessibleClubs(candidates, (id) => userCanAccessClubResource(session, id));
  const byId = new Map(candidates.map((c) => [c.memberId, c]));
  const created: string[] = [];
  const skipped: { memberId: string; why: string }[] = [];
  for (const id of ids) {
    const c = byId.get(id);
    if (!c) { skipped.push({ memberId: id, why: "Not due for review, or not yours to review" }); continue; }
    if (c.openRequest) { skipped.push({ memberId: id, why: "An erasure request is already open" }); continue; }
    const r = buildRequest({
      type: "erasure", subjectMemberId: id, subjectName: c.name, clubId: c.clubId, requesterRelation: "authorised_representative", requesterName: "Retention review", channel: "retention",
      details: `Membership ended ${c.lastPeriodEnd}. Started by the organisation under the retention policy.`, identityVerified: true, identityMethod: "known_to_club", actor: { userId: session.userId, name: session.name },
    });
    r.dueAt = new Date(Date.parse(r.receivedAt) + ORG_INITIATED_DAYS * 86_400_000).toISOString();
    await db.collection(REQUESTS).insertOne({ ...r });
    created.push(r.requestId);
  }
  return NextResponse.json({ created, skipped }, { status: 201 });
}

export const POST = auditedRoute(POST_handler);
