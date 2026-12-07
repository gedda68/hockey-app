// /api/admin/privacy-incidents — the data breach register.
//   GET   incidents you may see, each with its deadlines and clocks
//   POST  report a suspected or actual breach (any club or association administrator or registrar)
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { REPORTERS, OFFICERS, clockFor, deadlines, isClosed, newIncidentId, suggestedRisk, validateNew, type Incident } from "@/lib/privacy/breach";

export const INCIDENTS = "privacy_incidents";

export function withClocks(i: Incident, now = new Date()) {
  const d = deadlines(i).map((x) => ({ ...x, ...clockFor(x, now) }));
  return { ...i, deadlines: d, suggested: suggestedRisk(i), overdue: !isClosed(i.status) && d.some((x) => x.state === "overdue") };
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!(REPORTERS as readonly string[]).includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const db = (await clientPromise).db(dbName());
  let rows = (await db.collection(INCIDENTS).find({}).sort({ becameAwareAt: -1 }).limit(300).toArray()) as unknown as (Incident & { _id?: unknown })[];
  if (session.role !== "super-admin") {
    const mine = session.role === "association-admin" ? { associationId: session.associationId } : { clubId: session.clubId };
    rows = rows.filter((r) => (mine.associationId && r.associationId === mine.associationId) || (mine.clubId && r.clubId === mine.clubId) || r.reportedBy === session.userId);
  }
  const canManage = (OFFICERS as readonly string[]).includes(session.role);
  return NextResponse.json({ canManage, incidents: rows.map((r) => { const { _id, ...rest } = r; void _id; return withClocks(rest as Incident); }) });
}

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("incidents", "POST");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!(REPORTERS as readonly string[]).includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const problems = validateNew(b as never);
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
  const clubId = typeof b.clubId === "string" && b.clubId ? b.clubId : session.role === "club-admin" || session.role === "registrar" ? session.clubId : undefined;
  const associationId = typeof b.associationId === "string" && b.associationId ? b.associationId : session.associationId;
  if (session.role !== "super-admin") {
    const denied = clubId ? await assertScopeMatch(session, "club", clubId) : associationId ? await assertScopeMatch(session, "association", associationId) : null;
    if (denied) return denied;
  }
  const now = new Date().toISOString();
  const incident: Incident = {
    incidentId: newIncidentId(), title: String(b.title).trim().slice(0, 150), description: String(b.description).trim().slice(0, 4000),
    kinds: b.kinds as never, dataTypes: ((b.dataTypes as never) ?? []) as never, jurisdictions: b.jurisdictions as never,
    becameAwareAt: new Date(String(b.becameAwareAt)).toISOString(), ...(b.occurredAt ? { occurredAt: new Date(String(b.occurredAt)).toISOString() } : {}),
    ...(b.affectedCount !== undefined && b.affectedCount !== "" ? { affectedCount: Number(b.affectedCount) } : {}),
    ...(clubId ? { clubId } : {}), ...(associationId ? { associationId } : {}), reportedBy: session.userId, ...(session.name ? { reportedByName: session.name } : {}),
    status: "reported", steps: [{ action: "reported", by: session.userId, at: now }], createdAt: now, updatedAt: now,
  };
  const db = (await clientPromise).db(dbName());
  await db.collection(INCIDENTS).insertOne({ ...incident });
  return NextResponse.json({ incident: withClocks(incident) }, { status: 201 });
}
export const POST = auditedRoute(POST_handler);
