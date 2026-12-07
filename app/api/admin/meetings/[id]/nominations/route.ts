/**
 * POST  /api/admin/meetings/[id]/nominations   { positionId, nomineeId, nominatorId, seconderId, route?: "notified" | "floor" }
 *   The Returning Officer or Secretary records a nomination (a paper form, or from the floor on the day).
 *   Floor nominations are checked on the spot; an ineligible nominee is ruled out without a public reason.
 * PATCH { nominationId, action: "withdraw" }
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { managerContext, MEETINGS, NOMINATIONS } from "@/lib/meetings/server";
import { submitNomination, managerView, type MeetingDoc } from "@/lib/meetings/nominate";

type Ctx = { params: Promise<{ id: string }> };

async function POST_handler(request: NextRequest, { params }: Ctx) {
  const areaDenied = await areaGuard("comms", "POST");
  if (areaDenied) return areaDenied;

  try {
    const c = await managerContext();
    if ("error" in c) return c.error;
    const meeting = (await c.db.collection(MEETINGS).findOne({ meetingId: (await params).id, orgType: c.org.orgType, orgId: c.org.orgId }, { projection: { _id: 0 } })) as MeetingDoc | null;
    if (!meeting) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const r = await submitNomination(c.db, meeting, {
      positionId: String(b.positionId ?? ""), nomineeId: String(b.nomineeId ?? ""), newPerson: b.newPerson ? (b.newPerson as { name: string; email?: string; mobile?: string; dateOfBirth?: string }) : undefined, nominatorId: String(b.nominatorId ?? ""), seconderId: String(b.seconderId ?? ""),
      route: b.route === "floor" ? "floor" : "notified", asManager: true, by: c.me,
    });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    // A paper form already carries the nominee's signed consent and the seconder's signature.
    if (b.route !== "floor" && b.signedForm === true) {
      await c.db.collection(NOMINATIONS).updateOne({ nominationId: r.nomination.nominationId }, { $set: { consent: "given", seconded: true, viaPaperForm: true } });
      r.nomination.consent = "given"; r.nomination.seconded = true;
    }
    return NextResponse.json({ nomination: managerView(r.nomination) }, { status: 201 });
  } catch (e) {
    console.error("meeting nomination error:", e);
    return NextResponse.json({ error: "Failed to record the nomination" }, { status: 500 });
  }
}
export const POST = auditedRoute(POST_handler);

async function PATCH_handler(request: NextRequest, { params }: Ctx) {
  const areaDenied = await areaGuard("comms", "PATCH");
  if (areaDenied) return areaDenied;

  try {
    const c = await managerContext();
    if ("error" in c) return c.error;
    const id = (await params).id;
    const b = (await request.json().catch(() => ({}))) as { nominationId?: string; action?: string };
    if (b.action !== "withdraw") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    const m = await c.db.collection(MEETINGS).findOne({ meetingId: id, orgType: c.org.orgType, orgId: c.org.orgId });
    if (!m) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    if (m.resultsDeclaredAt) return NextResponse.json({ error: "Results have been declared" }, { status: 409 });
    const r = await c.db.collection(NOMINATIONS).updateOne({ nominationId: String(b.nominationId ?? ""), meetingId: id }, { $set: { status: "withdrawn", withdrawnAt: new Date().toISOString() } });
    if (!r.matchedCount) return NextResponse.json({ error: "Nomination not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("meeting nomination patch error:", e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
export const PATCH = auditedRoute(PATCH_handler);
