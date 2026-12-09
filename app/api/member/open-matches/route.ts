/**
 * GET    /api/member/open-matches                 → upcoming matches that still need officials, and whether I could take each
 * POST   { fixtureId }                            → "I can do this": tell the coordinator I'm willing (re-checked on the server)
 * DELETE ?fixtureId=                              → withdraw
 * Only for people on an association's official register. The coordinator makes the allocation.
 */
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import type { Db } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { umpireIdKeysFromRegister } from "@/lib/member/umpireSelfService";
import { INTEREST_COL, openMatchesFor } from "@/lib/officiating/openMatches";

async function who(): Promise<{ ok: false; response: NextResponse } | { ok: true; db: Db; me: string; ids: Set<string>; associationIds: string[] }> {
  const session = await getSession();
  if (!session) return { ok: false, response: NextResponse.json({ error: "Authentication required" }, { status: 401 }) };
  const db = await getDatabase();
  const me = await resolveSessionMemberId(db, session);
  if (!me) return { ok: false, response: NextResponse.json({ error: "No member profile on this account" }, { status: 400 }) };
  const regs = (await db.collection("association_official_register").find({ memberId: me, isActive: { $ne: false } }, { projection: { umpireNumber: 1, associationId: 1 } }).toArray()) as unknown as { umpireNumber?: unknown; associationId?: unknown }[];
  const associationIds = [...new Set(regs.map((r) => String(r.associationId ?? "")).filter(Boolean))];
  return { ok: true, db, me, ids: umpireIdKeysFromRegister(me, regs), associationIds };
}

export async function GET(): Promise<NextResponse> {
  try {
    const w = await who();
    if (!w.ok) return w.response;
    const matches = await openMatchesFor(w.db, { memberId: w.me, ids: w.ids, associationIds: w.associationIds });
    return NextResponse.json({ matches });
  } catch (e) {
    console.error("open-matches GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

async function POST_handler(request: NextRequest): Promise<NextResponse> {
  try {
    const w = await who();
    if (!w.ok) return w.response;
    const body = (await request.json().catch(() => ({}))) as { fixtureId?: unknown };
    const fixtureId = typeof body.fixtureId === "string" ? body.fixtureId.trim() : "";
    if (!fixtureId) return NextResponse.json({ error: "fixtureId is required" }, { status: 400 });
    const m = (await openMatchesFor(w.db, { memberId: w.me, ids: w.ids, associationIds: w.associationIds })).find((x) => x.fixtureId === fixtureId);
    if (!m) return NextResponse.json({ error: "That match isn't open to you." }, { status: 404 });
    if (!m.canDo) return NextResponse.json({ error: m.reasons[0] ?? "You can't take this match.", reasons: m.reasons }, { status: 409 });
    const now = new Date().toISOString();
    await w.db.collection(INTEREST_COL).updateOne(
      { fixtureId, umpireId: w.me },
      { $set: { seasonCompetitionId: m.seasonCompetitionId, owningAssociationId: m.owningAssociationId, withdrawnAt: null, createdAt: now }, $setOnInsert: { firstAt: now } },
      { upsert: true },
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("open-matches POST error:", e);
    return NextResponse.json({ error: "Failed to save" }, { status: 500 });
  }
}

async function DELETE_handler(request: NextRequest): Promise<NextResponse> {
  try {
    const w = await who();
    if (!w.ok) return w.response;
    const fixtureId = (request.nextUrl.searchParams.get("fixtureId") ?? "").trim();
    if (!fixtureId) return NextResponse.json({ error: "fixtureId is required" }, { status: 400 });
    await w.db.collection(INTEREST_COL).updateOne({ fixtureId, umpireId: w.me }, { $set: { withdrawnAt: new Date().toISOString() } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("open-matches DELETE error:", e);
    return NextResponse.json({ error: "Failed to withdraw" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
export const DELETE = auditedRoute(DELETE_handler);
