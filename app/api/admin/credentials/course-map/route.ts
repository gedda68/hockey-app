// GET /api/admin/credentials/course-map?associationId=   how HockeyEd course names map to our kinds and levels
// PUT /api/admin/credentials/course-map  { associationId, maps: [{ courseName, kind, levelKey? | scheme?, ignore? }] }
// Whoever verifies a kind of credential may map courses of that kind. Mapping applies to the association's own imports.
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { VERIFIER_ROLES, SAFETY_SCHEMES } from "@/lib/credentials/rules";
import { courseKey, isKind } from "@/lib/credentials/hockeyEdImport";
import { COURSE_MAP, loadCourseMap, loadLadders } from "@/lib/credentials/hockeyEdServer";

const anyVerifier = (role: string) => Object.values(VERIFIER_ROLES).some((r) => r.includes(role));

async function GET_handler(request: NextRequest) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!anyVerifier(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const associationId = new URL(request.url).searchParams.get("associationId") || session.associationId || "";
  if (!associationId) return NextResponse.json({ error: "Choose an association" }, { status: 400 });
  if (session.role !== "super-admin") { const g = await assertScopeMatch(session, "association", associationId); if (g) return g; }
  const db = (await clientPromise).db(dbName());
  return NextResponse.json({ associationId, maps: await loadCourseMap(db, associationId), ladders: await loadLadders(db, associationId), schemes: SAFETY_SCHEMES.map((s) => ({ key: s.key, label: s.label })) });
}

async function PUT_handler(request: NextRequest) {
  const areaDenied = await areaGuard("training", "PUT");
  if (areaDenied) return areaDenied;
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { associationId?: string; maps?: { courseName?: string; kind?: string; levelKey?: string; scheme?: string; ignore?: boolean }[] };
  const associationId = body.associationId || session.associationId || "";
  if (!associationId) return NextResponse.json({ error: "Choose an association" }, { status: 400 });
  if (session.role !== "super-admin") { const g = await assertScopeMatch(session, "association", associationId); if (g) return g; }
  const db = (await clientPromise).db(dbName());
  const ladders = await loadLadders(db, associationId);
  const problems: string[] = [];
  const docs = [];
  for (const m of (body.maps ?? []).slice(0, 500)) {
    const name = String(m.courseName ?? "").trim().slice(0, 200);
    if (!name || !isKind(m.kind)) { problems.push(`"${name || "(blank)"}": choose what kind of accreditation it is`); continue; }
    if (!(VERIFIER_ROLES[m.kind] ?? []).includes(session.role)) { problems.push(`"${name}": you can't map ${m.kind} courses`); continue; }
    if (!m.ignore) {
      if (m.kind === "safety" ? !SAFETY_SCHEMES.some((s) => s.key === m.scheme) : !(ladders[m.kind] ?? []).some((l) => l.key === m.levelKey)) { problems.push(`"${name}": choose its level`); continue; }
    }
    docs.push({ associationId, courseKey: courseKey(name), courseName: name, kind: m.kind, ...(m.kind === "safety" ? { scheme: m.scheme } : { levelKey: m.levelKey }), ignore: !!m.ignore, updatedAt: new Date().toISOString(), updatedBy: session.userId });
  }
  if (problems.length) return NextResponse.json({ error: problems.join(". "), problems }, { status: 422 });
  for (const d of docs) await db.collection(COURSE_MAP).updateOne({ associationId, courseKey: d.courseKey }, { $set: d }, { upsert: true });
  return NextResponse.json({ ok: true, saved: docs.length });
}

export const GET = GET_handler;
export const PUT = auditedRoute(PUT_handler);
