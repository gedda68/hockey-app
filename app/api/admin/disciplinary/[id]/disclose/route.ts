/**
 * POST /api/admin/disciplinary/[id]/disclose
 *   { requesterType: "governing-body" | "authority" | "other-club", requester, organisation, purpose, released, approvedBy?: [memberId, memberId] }
 * Logs a release of a record: date, requester, purpose, what was released and who approved it. Nothing is released verbally.
 * A sporting body or an authority needs a written request; another club needs a written request naming the person and
 * the purpose, approved by two executive officers. President and Secretary only.
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { registerContext, heldKeys, DISCIPLINARY, DISCLOSURES } from "@/lib/meetings/register";
import { newId } from "@/lib/meetings/server";

const TYPES = ["governing-body", "authority", "other-club"];

async function POST_handler(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const areaDenied = await areaGuard("incidents", "POST");
  if (areaDenied) return areaDenied;

  try {
    const c = await registerContext();
    if ("error" in c) return c.error;
    if (!c.canDisclose) return NextResponse.json({ error: "Only the President or Secretary may release a record" }, { status: 403 });
    const rec = await c.db.collection(DISCIPLINARY).findOne({ recordId: (await params).id, orgType: c.org.orgType, orgId: c.org.orgId });
    if (!rec) return NextResponse.json({ error: "Record not found" }, { status: 404 });
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const type = String(b.requesterType ?? "");
    const requester = String(b.requester ?? "").trim().slice(0, 120), organisation = String(b.organisation ?? "").trim().slice(0, 160);
    const purpose = String(b.purpose ?? "").trim().slice(0, 500), released = String(b.released ?? "").trim().slice(0, 1000);
    if (!TYPES.includes(type)) return NextResponse.json({ error: "Choose who is asking" }, { status: 400 });
    if (!requester || !organisation || !purpose || !released) return NextResponse.json({ error: "Enter who asked, their organisation, the purpose and what was released" }, { status: 400 });
    const approvers = [...new Set(((b.approvedBy as unknown[]) ?? []).map(String))];
    if (type === "other-club") {
      if (approvers.length < 2) return NextResponse.json({ error: "Releasing to another club needs two executive officers to approve it" }, { status: 400 });
      for (const a of approvers) {
        const keys = await heldKeys(c.db, a, c.org.orgType, c.org.orgId);
        if (!keys.some((k) => /:(president|vice-president|secretary|treasurer)$/.test(k))) return NextResponse.json({ error: "Each approver must hold an executive position" }, { status: 400 });
      }
    }
    const entry = { disclosureId: newId("DSC"), recordId: rec.recordId, memberId: rec.memberId, orgType: c.org.orgType, orgId: c.org.orgId, date: new Date().toISOString(), requesterType: type, requester, organisation, purpose, released, approvedBy: approvers, releasedBy: c.me };
    await c.db.collection(DISCLOSURES).insertOne({ ...entry });
    return NextResponse.json({ disclosure: entry }, { status: 201 });
  } catch (e) {
    console.error("disclose error:", e);
    return NextResponse.json({ error: "Failed to log the release" }, { status: 500 });
  }
}
export const POST = auditedRoute(POST_handler);
