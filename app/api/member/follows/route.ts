/**
 * GET    /api/member/follows                      — what I follow, each with a count of unread live alerts
 * GET    /api/member/follows?kind=&targetId=      — am I following this one?
 * POST   /api/member/follows                      — follow something { kind, targetId, goals?, results? }
 * PATCH  /api/member/follows                      — change what I hear { kind, targetId, goals?, results? }
 *                                                   or mark alerts seen { action: "seen", kind?, targetId? }
 * DELETE /api/member/follows?kind=&targetId=      — stop following
 *
 * Private to the signed-in member. Children and protected people can't be followed.
 */

import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { getSession } from "@/lib/auth/session";
import { getDatabase } from "@/lib/mongodb";
import { FOLLOWS_COLLECTION, FOLLOW_KINDS, FollowBody, MAX_FOLLOWS, badgeCounts, followKey, hrefFor, type FollowRow } from "@/lib/follows/follows";
import { resolveFollowTarget } from "@/lib/follows/resolveTarget";

const COLLECTION_NOTIFICATIONS = "member_notifications";
const SeenBody = z.object({ action: z.literal("seen"), kind: z.enum(FOLLOW_KINDS).optional(), targetId: z.string().trim().min(1).max(120).optional() }).strict();

async function me() {
  const session = await getSession();
  return session?.memberId ? String(session.memberId) : null;
}
const noAuth = () => NextResponse.json({ error: "Member session required" }, { status: 401 });
const fail = (e: unknown) => {
  if (e instanceof ZodError) return NextResponse.json({ error: "Validation failed", details: e.issues }, { status: 400 });
  console.error("follows route error:", e);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
};

export async function GET(request: NextRequest) {
  const memberId = await me();
  if (!memberId) return noAuth();
  try {
    const db = await getDatabase();
    const col = db.collection(FOLLOWS_COLLECTION);
    const kind = request.nextUrl.searchParams.get("kind");
    const targetId = request.nextUrl.searchParams.get("targetId");
    if (kind && targetId) {
      const row = (await col.findOne({ memberId, kind, targetId }, { projection: { _id: 0 } })) as unknown as FollowRow | null;
      return NextResponse.json({ following: !!row, goals: row?.goals ?? true, results: row?.results ?? true });
    }
    const rows = (await col.find({ memberId }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(MAX_FOLLOWS).toArray()) as unknown as FollowRow[];
    const unread = (await db.collection(COLLECTION_NOTIFICATIONS).find({ memberId, source: "live", readAt: null, dismissedAt: null }, { projection: { refs: 1 } }).limit(500).toArray()) as unknown as { refs?: string[] }[];
    const counts = badgeCounts(unread);
    const follows = rows.map((r) => ({ ...r, href: hrefFor(r.kind, r.targetId), badge: counts[followKey(r.kind, r.targetId)] ?? 0 }));
    return NextResponse.json({ follows, totalBadge: unread.length }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(e);
  }
}

async function POST_handler(request: NextRequest) {
  const memberId = await me();
  if (!memberId) return noAuth();
  try {
    const body = FollowBody.parse(await request.json());
    const db = await getDatabase();
    const col = db.collection(FOLLOWS_COLLECTION);
    const existing = await col.findOne({ memberId, kind: body.kind, targetId: body.targetId }, { projection: { followId: 1 } });
    if (!existing && (await col.countDocuments({ memberId })) >= MAX_FOLLOWS) {
      return NextResponse.json({ error: `You can follow up to ${MAX_FOLLOWS} things. Stop following something first.` }, { status: 409 });
    }
    const target = await resolveFollowTarget(db, body.kind, body.targetId);
    if (!target) return NextResponse.json({ error: "That can't be followed." }, { status: 404 });
    await col.updateOne(
      { memberId, kind: body.kind, targetId: body.targetId },
      { $setOnInsert: { followId: `fol-${randomUUID()}`, memberId, kind: body.kind, targetId: body.targetId, createdAt: new Date().toISOString() }, $set: { name: target.name, goals: body.goals ?? true, results: body.results ?? true } },
      { upsert: true },
    );
    return NextResponse.json({ ok: true, name: target.name });
  } catch (e) {
    return fail(e);
  }
}

async function PATCH_handler(request: NextRequest) {
  const memberId = await me();
  if (!memberId) return noAuth();
  try {
    const raw = await request.json();
    const db = await getDatabase();
    if (raw?.action === "seen") {
      const s = SeenBody.parse(raw);
      const filter: Record<string, unknown> = { memberId, source: "live", readAt: null };
      if (s.kind && s.targetId) filter.refs = followKey(s.kind, s.targetId);
      await db.collection(COLLECTION_NOTIFICATIONS).updateMany(filter, { $set: { readAt: new Date().toISOString() } });
      return NextResponse.json({ ok: true });
    }
    const body = FollowBody.parse(raw);
    const $set: Record<string, boolean> = {};
    if (typeof body.goals === "boolean") $set.goals = body.goals;
    if (typeof body.results === "boolean") $set.results = body.results;
    if (Object.keys($set).length === 0) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
    const r = await db.collection(FOLLOWS_COLLECTION).updateOne({ memberId, kind: body.kind, targetId: body.targetId }, { $set });
    return r.matchedCount ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "You're not following that." }, { status: 404 });
  } catch (e) {
    return fail(e);
  }
}

async function DELETE_handler(request: NextRequest) {
  const memberId = await me();
  if (!memberId) return noAuth();
  const kind = request.nextUrl.searchParams.get("kind");
  const targetId = request.nextUrl.searchParams.get("targetId");
  if (!kind || !targetId || !(FOLLOW_KINDS as readonly string[]).includes(kind)) return NextResponse.json({ error: "kind and targetId required" }, { status: 400 });
  try {
    const db = await getDatabase();
    await db.collection(FOLLOWS_COLLECTION).deleteOne({ memberId, kind, targetId });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

export const POST = auditedRoute(POST_handler);
export const PATCH = auditedRoute(PATCH_handler);
export const DELETE = auditedRoute(DELETE_handler);
