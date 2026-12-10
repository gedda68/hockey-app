/**
 * GET    /api/member/open-technical                         → technical roles still to fill that I hold and could do
 * POST   { seasonCompetitionId, roleKey }                   → "I can do this"
 * DELETE ?seasonCompetitionId=&roleKey=                     → withdraw
 * The coordinator makes the appointment.
 */
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { openTechnicalFor } from "@/lib/officiating/openTechnical";
import { notifyTechnicalKeen, shouldNotify } from "@/lib/officiating/technicalKeenNotice";
import { TECH_INTEREST_COL } from "@/lib/officiating/technicalPositions";

async function who() {
  const session = await getSession();
  if (!session) return { ok: false, response: NextResponse.json({ error: "Authentication required" }, { status: 401 }) } as const;
  const db = await getDatabase();
  const me = await resolveSessionMemberId(db, session);
  if (!me) return { ok: false, response: NextResponse.json({ error: "No member profile on this account" }, { status: 400 }) } as const;
  return { ok: true, db, me } as const;
}

export async function GET(): Promise<NextResponse> {
  try {
    const w = await who();
    if (!w.ok) return w.response;
    return NextResponse.json({ positions: await openTechnicalFor(w.db, w.me) });
  } catch (e) {
    console.error("open-technical GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

async function POST_handler(request: NextRequest): Promise<NextResponse> {
  try {
    const w = await who();
    if (!w.ok) return w.response;
    const b = (await request.json().catch(() => ({}))) as { seasonCompetitionId?: unknown; roleKey?: unknown };
    const seasonCompetitionId = String(b.seasonCompetitionId ?? "").trim(), roleKey = String(b.roleKey ?? "").trim();
    const p = (await openTechnicalFor(w.db, w.me)).find((x) => x.seasonCompetitionId === seasonCompetitionId && x.roleKey === roleKey);
    if (!p) return NextResponse.json({ error: "That role is not open to you." }, { status: 404 });
    const prev = await w.db.collection(TECH_INTEREST_COL).findOne({ seasonCompetitionId, roleKey, memberId: w.me }, { projection: { withdrawnAt: 1 } });
    await w.db.collection(TECH_INTEREST_COL).updateOne({ seasonCompetitionId, roleKey, memberId: w.me }, { $set: { withdrawnAt: null, createdAt: new Date().toISOString(), owningAssociationId: p.associationId } }, { upsert: true });
    // Tell the people who allocate officials, once per person and role.
    if (shouldNotify(prev)) await notifyTechnicalKeen(w.db, { memberId: w.me, associationId: p.associationId, seasonCompetitionId, competitionName: p.competitionName, roleLabel: p.roleLabel, open: p.open });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("open-technical POST error:", e);
    return NextResponse.json({ error: "Failed to save" }, { status: 500 });
  }
}

async function DELETE_handler(request: NextRequest): Promise<NextResponse> {
  try {
    const w = await who();
    if (!w.ok) return w.response;
    const sp = request.nextUrl.searchParams;
    const seasonCompetitionId = (sp.get("seasonCompetitionId") ?? "").trim(), roleKey = (sp.get("roleKey") ?? "").trim();
    if (!seasonCompetitionId || !roleKey) return NextResponse.json({ error: "seasonCompetitionId and roleKey are required" }, { status: 400 });
    await w.db.collection(TECH_INTEREST_COL).updateOne({ seasonCompetitionId, roleKey, memberId: w.me }, { $set: { withdrawnAt: new Date().toISOString() } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("open-technical DELETE error:", e);
    return NextResponse.json({ error: "Failed to withdraw" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
export const DELETE = auditedRoute(DELETE_handler);
