// /api/admin/integrity-cases
//   GET   the cases you are on, as the role you hold on each (manager, investigator, panel, complainant, respondent),
//         each shown only as much as that role may see. ?people=name searches uninvolved people to appoint.
//   POST  a case manager records a concern on someone's behalf (phone, email, in person)
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { canOpen, rolesFor, validateLodge, view, type Case, type Category } from "@/lib/integrity/rules";
import { CASES, buildCase, placeCase, strip } from "@/lib/integrity/server";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  const me = await resolveSessionMemberId(db, session);
  const ids = [session.userId, me].filter(Boolean) as string[];

  const q = new URL(request.url).searchParams.get("people");
  if (q !== null) {
    if (!["club-admin", "association-admin", "super-admin"].includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const term = q.trim().replace(/[^\w\s'-]/g, "").slice(0, 40);
    if (term.length < 2) return NextResponse.json({ people: [] });
    const rx = new RegExp(term.split(/\s+/).join(".*"), "i");
    const scope: Doc = {};
    if (session.role === "club-admin" && session.clubId) scope["membership.clubId"] = session.clubId;
    if (session.role === "association-admin" && session.associationId) {
      const clubs = (await db.collection("clubs").find({ parentAssociationId: session.associationId }).project({ id: 1 }).toArray()).map((c) => String(c.id));
      scope["membership.clubId"] = { $in: clubs };
    }
    const rows = (await db.collection("members").find({ ...scope, $or: [{ "personalInfo.firstName": rx }, { "personalInfo.lastName": rx }] }).project({ memberId: 1, personalInfo: 1, "membership.clubId": 1 }).limit(15).toArray()) as Doc[];
    return NextResponse.json({ people: rows.map((m) => ({ memberId: m.memberId, name: `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim(), clubId: m.membership?.clubId })) });
  }

  const or: Doc[] = [{ complainantId: { $in: ids } }, { respondentId: { $in: ids } }, { investigatorId: { $in: ids } }, { panel: { $in: ids } }];
  if (session.role === "club-admin" && session.clubId) or.push({ level: "club", clubId: session.clubId });
  if (session.role === "association-admin" && session.associationId) or.push({ level: "association", associationId: session.associationId });
  if (session.role === "super-admin") or.push({ level: "state" });
  const rows = (await db.collection(CASES).find({ $or: or }).sort({ updatedAt: -1 }).limit(300).toArray()) as unknown as Case[];
  const actor = { userId: session.userId, memberId: me, role: session.role, clubId: session.clubId, associationId: session.associationId };
  const out = rows.flatMap((c) => {
    const roles = rolesFor(c, actor);
    if (!canOpen(roles)) return [];
    const { accessKeyHash, ...rest } = strip(c as Case & { accessKeyHash?: string }) as Case & { accessKeyHash?: string };
    void accessKeyHash;
    return [view(rest as Case, roles)];
  });
  return NextResponse.json({ cases: out, canManage: ["club-admin", "association-admin", "super-admin"].includes(session.role) });
}

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("incidents", "POST");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["club-admin", "association-admin", "super-admin"].includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const problems = validateLodge(b as never);
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
  const clubId = session.role === "club-admin" ? session.clubId ?? undefined : typeof b.clubId === "string" && b.clubId ? b.clubId : undefined;
  const associationId = session.role === "association-admin" ? session.associationId ?? undefined : typeof b.associationId === "string" && b.associationId ? b.associationId : undefined;
  if (!clubId && !associationId) return NextResponse.json({ error: "Choose the club or association" }, { status: 400 });
  if (session.role !== "super-admin") { const denied = clubId ? await assertScopeMatch(session, "club", clubId) : await assertScopeMatch(session, "association", associationId as string); if (denied) return denied; }
  const db = (await clientPromise).db(dbName());
  const complainantId = typeof b.complainantId === "string" && b.complainantId ? b.complainantId : null;
  const respondentId = typeof b.respondentId === "string" && b.respondentId ? b.respondentId : null;
  const place = await placeCase(db, clubId, associationId, [complainantId, respondentId].filter(Boolean) as string[]);
  const c = buildCase({ channel: "admin", complainantId, lodgedBy: session.userId, category: b.category as Category, summary: String(b.summary), description: String(b.description), incidentDate: typeof b.incidentDate === "string" ? b.incidentDate : undefined, respondentId, respondentName: typeof b.respondentName === "string" ? b.respondentName : undefined, place });
  await db.collection(CASES).insertOne({ ...c });
  return NextResponse.json({ ref: c.ref, caseId: c.caseId }, { status: 201 });
}

export const POST = auditedRoute(POST_handler);
