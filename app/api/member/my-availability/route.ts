/**
 * GET    /api/member/my-availability          → my entries that haven't finished yet
 * POST   { kind, from, to, note? }            → add one
 * DELETE ?id=<availabilityId>                  → remove one of mine
 * Collection: member_availability. Always scoped to the signed-in member.
 */

import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { tournamentSpansFor } from "@/lib/officiating/tournamentAttendance";
import { umpireIdKeysFromRegister } from "@/lib/member/umpireSelfService";
import { cleanAvailability, todayInZone } from "@/lib/member/availability";

const COL = "member_availability";
const today = () => todayInZone();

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
    const entries = await w.db.collection(COL).find({ memberId: w.me, to: { $gte: today() } }, { projection: { _id: 0 } }).sort({ from: 1 }).limit(200).toArray();
    // Away at a tournament is automatic: shown here so they can see why they are not offered other matches.
    const regs = (await w.db.collection("association_official_register").find({ memberId: w.me, isActive: { $ne: false } }, { projection: { umpireNumber: 1 } }).toArray()) as unknown as { umpireNumber?: unknown }[];
    const spans = await tournamentSpansFor(w.db, [...umpireIdKeysFromRegister(w.me, regs)]).catch(() => []);
    const auto = spans.map((s) => ({ availabilityId: `auto-${s.seasonCompetitionId}`, memberId: w.me, kind: "unavailable", from: s.fromDay, to: s.toDay, note: `At the ${s.name} tournament`, auto: true }));
    return NextResponse.json({ entries: [...entries, ...auto].sort((a, b) => String(a.from).localeCompare(String(b.from))) });
  } catch (e) {
    console.error("my-availability GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

async function POST_handler(request: NextRequest): Promise<NextResponse> {
  try {
    const w = await who();
    if (!w.ok) return w.response;
    const v = cleanAvailability(await request.json().catch(() => null), today());
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    const entry = {
      availabilityId: `AV-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      memberId: w.me,
      ...v.value,
      createdAt: new Date().toISOString(),
    };
    await w.db.collection(COL).insertOne({ ...entry });
    return NextResponse.json({ success: true, entry }, { status: 201 });
  } catch (e) {
    console.error("my-availability POST error:", e);
    return NextResponse.json({ error: "Failed to save" }, { status: 500 });
  }
}

async function DELETE_handler(request: NextRequest): Promise<NextResponse> {
  try {
    const w = await who();
    if (!w.ok) return w.response;
    const id = new URL(request.url).searchParams.get("id") ?? "";
    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
    const r = await w.db.collection(COL).deleteOne({ availabilityId: id, memberId: w.me });
    if (!r.deletedCount) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("my-availability DELETE error:", e);
    return NextResponse.json({ error: "Failed to remove" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
export const DELETE = auditedRoute(DELETE_handler);
