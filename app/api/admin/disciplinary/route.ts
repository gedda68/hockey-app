/**
 * GET  /api/admin/disciplinary   the register for this club or association (every read is logged)
 * POST /api/admin/disciplinary   { memberId, findingDate, constitutionClause, reason, decisionBy, appeal?, memberNotifiedDate?, roleKey? }
 * Restricted to the President, Secretary and Member Protection Officer. A record makes the member permanently ineligible for any position.
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { registerContext, cleanRecord, createDisciplinaryRecord, logRead, unseal, DISCIPLINARY } from "@/lib/meetings/register";
import { nameOf } from "@/lib/meetings/server";

export async function GET() {
  try {
    const c = await registerContext();
    if ("error" in c) return c.error;
    const rows = await c.db.collection(DISCIPLINARY).find({ orgType: c.org.orgType, orgId: c.org.orgId }, { projection: { _id: 0 } }).sort({ findingDate: -1 }).limit(500).toArray();
    const people = await c.db.collection("members").find({ memberId: { $in: rows.map((r) => String(r.memberId)) } }, { projection: { memberId: 1, personalInfo: 1 } }).toArray();
    await logRead(c.db, { me: c.me, name: c.session.name }, c.org, `list (${rows.length} records)`);
    return NextResponse.json({ canDisclose: c.canDisclose, records: rows.map((r) => ({ ...r, memberName: nameOf(people.find((p) => p.memberId === r.memberId)), reason: unseal(String(r.reason)) })) });
  } catch (e) {
    console.error("disciplinary list error:", e);
    return NextResponse.json({ error: "Failed to load the register" }, { status: 500 });
  }
}

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("incidents", "POST");
  if (areaDenied) return areaDenied;

  try {
    const c = await registerContext();
    if ("error" in c) return c.error;
    const v = cleanRecord((await request.json().catch(() => ({}))) as Record<string, unknown>);
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    const recordId = await createDisciplinaryRecord(c.db, c.org, v.value, c.me);
    return NextResponse.json({ recordId }, { status: 201 });
  } catch (e) {
    console.error("disciplinary create error:", e);
    return NextResponse.json({ error: "Failed to record the finding" }, { status: 500 });
  }
}
export const POST = auditedRoute(POST_handler);
