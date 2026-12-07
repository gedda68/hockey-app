/**
 * GET  /api/admin/meetings              → this club or association's meetings (newest first) and the positions it can fill
 * POST /api/admin/meetings              { kind, purpose, title?, meetingAt, location?, onlineLink?, description?, quorum?, positions[] }
 * Needs Users & Roles at Edit or above (the Secretary and President have it).
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { managerContext, positionRoles, cleanPositions, MEETINGS, newId } from "@/lib/meetings/server";
import { PURPOSES, nominationsCloseAt, type MeetingPurpose } from "@/lib/meetings/meetings";

export async function GET() {
  try {
    const c = await managerContext();
    if ("error" in c) return c.error;
    const meetings = await c.db.collection(MEETINGS).find({ orgType: c.org.orgType, orgId: c.org.orgId }, { projection: { _id: 0 } }).sort({ meetingAt: -1 }).limit(100).toArray();
    return NextResponse.json({ meetings, roles: positionRoles(c.org.orgType, c.org.orgId), purposes: PURPOSES });
  } catch (e) {
    console.error("meetings list error:", e);
    return NextResponse.json({ error: "Failed to load meetings" }, { status: 500 });
  }
}

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("comms", "POST");
  if (areaDenied) return areaDenied;

  try {
    const c = await managerContext();
    if ("error" in c) return c.error;
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const purpose = String(b.purpose ?? (b.kind === "agm" ? "agm" : "casual-vacancy")) as MeetingPurpose;
    if (!PURPOSES[purpose]) return NextResponse.json({ error: "Choose what the meeting is for" }, { status: 400 });
    const kind = purpose === "agm" ? "agm" : "special";
    const at = new Date(String(b.meetingAt ?? ""));
    if (Number.isNaN(at.getTime())) return NextResponse.json({ error: "Set the meeting date and time" }, { status: 400 });
    if (at <= new Date()) return NextResponse.json({ error: "The meeting must be in the future" }, { status: 400 });
    const p = cleanPositions(b.positions, c.org.orgType, c.org.orgId);
    if (!p.ok) return NextResponse.json({ error: p.error }, { status: 400 });
    if (PURPOSES[purpose].elects && p.positions.length === 0) return NextResponse.json({ error: "Add at least one position to elect" }, { status: 400 });

    const doc = {
      meetingId: newId("MTG"), orgType: c.org.orgType, orgId: c.org.orgId, kind, purpose,
      title: String(b.title ?? "").trim().slice(0, 120) || (kind === "agm" ? `AGM ${at.getUTCFullYear()}` : PURPOSES[purpose].label),
      meetingAt: at.toISOString(), location: String(b.location ?? "").slice(0, 200), onlineLink: String(b.onlineLink ?? "").slice(0, 300),
      description: String(b.description ?? "").slice(0, 2000), quorum: Math.max(0, Math.round(Number(b.quorum) || 0)),
      status: "draft", nominationsCloseAt: nominationsCloseAt(kind, at)?.toISOString(), positions: p.positions,
      createdAt: new Date().toISOString(), createdBy: c.me || String(c.session.name ?? ""),
    };
    await c.db.collection(MEETINGS).insertOne({ ...doc });
    return NextResponse.json({ meeting: doc }, { status: 201 });
  } catch (e) {
    console.error("meetings create error:", e);
    return NextResponse.json({ error: "Failed to create the meeting" }, { status: 500 });
  }
}
export const POST = auditedRoute(POST_handler);
