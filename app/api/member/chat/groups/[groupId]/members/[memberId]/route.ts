/**
 * PATCH  .../members/[memberId] — { role: "moderator" | "member" } make someone an administrator, or step them down (administrators only).
 * DELETE .../members/[memberId] — remove someone (administrators), or leave the chat yourself (use your own id).
 * A chat always keeps at least one administrator.
 */

import { NextRequest, NextResponse } from "next/server";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { getDatabase } from "@/lib/mongodb";
import { CHAT_GROUPS, CHAT_MEMBERS } from "@/lib/chat/groups";
import { MemberPatchBody, canModerate, wouldLeaveNoAdmin } from "@/lib/chat/rules";
import { chatMemberId, membershipOf, noAuth } from "@/lib/chat/server";

type Ctx = { params: Promise<{ groupId: string; memberId: string }> };
const ACTIVE = { $nin: ["invited", "removed"] };

async function admins(db: Awaited<ReturnType<typeof getDatabase>>, groupId: string) {
  return (await db.collection(CHAT_MEMBERS).find({ groupId, role: "moderator", status: ACTIVE }, { projection: { memberId: 1 } }).toArray()).map((m) => String(m.memberId));
}

async function PATCH_handler(request: NextRequest, { params }: Ctx) {
  const me = await chatMemberId();
  if (!me) return noAuth();
  const { groupId, memberId } = await params;
  const parsed = MemberPatchBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  const db = await getDatabase();
  const place = await membershipOf(db, groupId, me);
  if (!place) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (place.group.kind === "direct") return NextResponse.json({ error: "Private chats have no administrators" }, { status: 400 });
  if (!canModerate(place.member.role)) return NextResponse.json({ error: "Only an administrator can do that" }, { status: 403 });
  const target = await db.collection(CHAT_MEMBERS).findOne({ groupId, memberId, status: ACTIVE });
  if (!target) return NextResponse.json({ error: "That person isn't in this chat" }, { status: 404 });
  if (parsed.data.role === "member" && wouldLeaveNoAdmin(await admins(db, groupId), memberId)) {
    return NextResponse.json({ error: "A chat needs at least one administrator. Make someone else an administrator first." }, { status: 409 });
  }
  // `manual` keeps a hand-made administrator from being reset when the roster is re-read.
  await db.collection(CHAT_MEMBERS).updateOne({ groupId, memberId }, { $set: { role: parsed.data.role, manualRole: true } });
  return NextResponse.json({ ok: true });
}

async function DELETE_handler(_request: NextRequest, { params }: Ctx) {
  const me = await chatMemberId();
  if (!me) return noAuth();
  const { groupId, memberId } = await params;
  const db = await getDatabase();
  const place = await membershipOf(db, groupId, me, { allowLocked: memberId === me });
  if (!place) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const self = memberId === me;
  if (!self && !canModerate(place.member.role)) return NextResponse.json({ error: "Only an administrator can remove people" }, { status: 403 });
  if (place.group.kind === "direct" && !self) return NextResponse.json({ error: "Not allowed" }, { status: 400 });
  if (wouldLeaveNoAdmin(await admins(db, groupId), memberId)) {
    return NextResponse.json({ error: "A chat needs at least one administrator. Make someone else an administrator first." }, { status: 409 });
  }
  const target = await db.collection(CHAT_MEMBERS).findOne({ groupId, memberId });
  if (!target) return NextResponse.json({ error: "That person isn't in this chat" }, { status: 404 });
  // Roster-based places are kept as "removed" so they aren't re-added the next time the roster is read.
  if (target.auto) await db.collection(CHAT_MEMBERS).updateOne({ groupId, memberId }, { $set: { status: "removed", role: "member" } });
  else await db.collection(CHAT_MEMBERS).deleteOne({ groupId, memberId });
  if (place.group.kind === "direct") await db.collection(CHAT_GROUPS).updateOne({ groupId }, { $set: { closedBy: me } });
  return NextResponse.json({ ok: true });
}
export const PATCH = auditedRoute(PATCH_handler);
export const DELETE = auditedRoute(DELETE_handler);
