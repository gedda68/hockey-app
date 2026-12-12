// PATCH /api/member/chat/groups/[groupId]
//   { muted }                    — switch this chat's badge and alerts off or on for me
//   { respond: "accept"|"decline" } — answer an invitation to join
//   { name }                     — rename (administrators; not for private chats)

import { NextRequest, NextResponse } from "next/server";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { getDatabase } from "@/lib/mongodb";
import { CHAT_GROUPS, CHAT_MEMBERS } from "@/lib/chat/groups";
import { GroupPatchBody, canModerate } from "@/lib/chat/rules";
import { chatMemberId, membershipOf, noAuth } from "@/lib/chat/server";

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ groupId: string }> }) {
  const me = await chatMemberId();
  if (!me) return noAuth();
  const { groupId } = await params;
  const parsed = GroupPatchBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  const db = await getDatabase();
  const a = parsed.data;

  if ("respond" in a) {
    const inv = await db.collection(CHAT_MEMBERS).findOne({ groupId, memberId: me, status: "invited" });
    if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (a.respond === "decline") await db.collection(CHAT_MEMBERS).deleteOne({ groupId, memberId: me, status: "invited" });
    else await db.collection(CHAT_MEMBERS).updateOne({ groupId, memberId: me }, { $set: { status: "active", lastReadAt: new Date().toISOString(), joinedAt: new Date().toISOString() } });
    return NextResponse.json({ ok: true });
  }

  const place = await membershipOf(db, groupId, me, { allowLocked: true });
  if (!place) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if ("muted" in a) {
    await db.collection(CHAT_MEMBERS).updateOne({ groupId, memberId: me }, { $set: { muted: a.muted } });
    return NextResponse.json({ ok: true });
  }
  if (place.group.kind === "direct" || place.group.kind === "club") return NextResponse.json({ error: "This chat can't be renamed" }, { status: 400 });
  if (!canModerate(place.member.role)) return NextResponse.json({ error: "Only an administrator can rename the chat" }, { status: 403 });
  await db.collection(CHAT_GROUPS).updateOne({ groupId }, { $set: { name: a.name } });
  return NextResponse.json({ ok: true });
}
export const PATCH = auditedRoute(PATCH_handler);
