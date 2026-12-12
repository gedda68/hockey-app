/**
 * GET  /api/member/chat/groups/[groupId]/members — who is in the chat (and who is invited), with who is an administrator.
 * POST /api/member/chat/groups/[groupId]/members — { memberIds } invite people (administrators only). They join when they accept.
 */

import { NextRequest, NextResponse } from "next/server";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { getDatabase } from "@/lib/mongodb";
import { CHAT_MEMBERS } from "@/lib/chat/groups";
import { contactIds, nameOf } from "@/lib/chat/contacts";
import { AddMembersBody, MAX_GROUP_MEMBERS, canModerate, canUsePrivateChat } from "@/lib/chat/rules";
import { chatMemberId, membershipOf, noAuth } from "@/lib/chat/server";

type Ctx = { params: Promise<{ groupId: string }> };

export async function GET(_r: NextRequest, { params }: Ctx) {
  const me = await chatMemberId();
  if (!me) return noAuth();
  const { groupId } = await params;
  const db = await getDatabase();
  const place = await membershipOf(db, groupId, me);
  if (!place) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const rows = await db.collection(CHAT_MEMBERS).find({ groupId, status: { $ne: "removed" } }).limit(500).toArray();
  const people = await db.collection("members").find({ memberId: { $in: rows.map((r) => String(r.memberId)) } }, { projection: { memberId: 1, personalInfo: 1 } }).toArray();
  const byId = new Map(people.map((p) => [String(p.memberId), p]));
  const members = rows.map((r) => ({
    memberId: String(r.memberId), name: String(r.memberId) === me ? "You" : nameOf(byId.get(String(r.memberId)), true),
    role: String(r.role ?? "member"), invited: r.status === "invited", mine: String(r.memberId) === me,
  })).sort((a, b) => Number(b.role === "moderator") - Number(a.role === "moderator") || a.name.localeCompare(b.name));
  return NextResponse.json({ members, kind: String(place.group.kind), iAmAdmin: canModerate(place.member.role), adminCount: members.filter((m) => m.role === "moderator" && !m.invited).length }, { headers: { "Cache-Control": "no-store" } });
}

async function POST_handler(request: NextRequest, { params }: Ctx) {
  const me = await chatMemberId();
  if (!me) return noAuth();
  const { groupId } = await params;
  const parsed = AddMembersBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  const db = await getDatabase();
  const place = await membershipOf(db, groupId, me);
  if (!place) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (place.group.kind === "direct") return NextResponse.json({ error: "Private chats can't have more people added" }, { status: 400 });
  if (!canModerate(place.member.role)) return NextResponse.json({ error: "Only an administrator can add people" }, { status: 403 });

  const known = await contactIds(db, me);
  const wanted = [...new Set(parsed.data.memberIds)].filter((id) => known.has(id));
  const people = await db.collection("members").find({ memberId: { $in: wanted } }, { projection: { memberId: 1, personalInfo: 1 } }).toArray();
  const eligible = people.filter((p) => canUsePrivateChat(p.personalInfo?.dateOfBirth)).map((p) => String(p.memberId));
  const existing = await db.collection(CHAT_MEMBERS).find({ groupId, memberId: { $in: eligible }, status: { $ne: "removed" } }, { projection: { memberId: 1 } }).toArray();
  const have = new Set(existing.map((e) => String(e.memberId)));
  const room = MAX_GROUP_MEMBERS - (await db.collection(CHAT_MEMBERS).countDocuments({ groupId, status: { $ne: "removed" } }));
  const now = new Date().toISOString();
  const toInvite = eligible.filter((id) => !have.has(id)).slice(0, Math.max(0, room));
  for (const id of toInvite) {
    await db.collection(CHAT_MEMBERS).updateOne({ groupId, memberId: id }, { $set: { groupId, memberId: id, role: "member", status: "invited", invitedBy: me, joinedAt: now, lastReadAt: now, muted: false, auto: false } }, { upsert: true });
  }
  return NextResponse.json({ ok: true, invited: toInvite.length, skipped: parsed.data.memberIds.length - toInvite.length });
}
export const POST = auditedRoute(POST_handler);
