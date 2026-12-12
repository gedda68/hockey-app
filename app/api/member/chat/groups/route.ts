// GET  /api/member/chat/groups — the chats I'm in (team, club, my own groups, private), unread counts, latest message, and invitations.
// POST /api/member/chat/groups — { kind:"group", name, memberIds } starts a group and invites people;
//                                { kind:"direct", memberId } opens a private chat (both people 16 or over, and who share a chat already).

import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { chatKeyConfigured, openMessage } from "@/lib/chat/crypto";
import { CHAT_GROUPS, CHAT_MEMBERS, CHAT_MESSAGES, ensureMemberGroups } from "@/lib/chat/groups";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { CreateGroupBody, MAX_GROUP_MEMBERS, canPost, canUsePrivateChat, directGroupId } from "@/lib/chat/rules";
import { contactIds, nameOf } from "@/lib/chat/contacts";
import { stickerById } from "@/lib/chat/stickers";
import { chatMemberId, noAuth } from "@/lib/chat/server";

export async function GET() {
  const me = await chatMemberId();
  if (!me) return noAuth();
  try {
    const db = await getDatabase();
    const { minor } = await ensureMemberGroups(db, me);
    const self = await db.collection("members").findOne({ memberId: me }, { projection: { personalInfo: 1 } });
    const places = await db.collection(CHAT_MEMBERS).find({ memberId: me, status: { $ne: "removed" } }).limit(200).toArray();
    const groups = await db.collection(CHAT_GROUPS).find({ groupId: { $in: places.map((p) => String(p.groupId)) } }).toArray();
    const byId = new Map(groups.map((g) => [String(g.groupId), g]));

    const invites = places.filter((p) => p.status === "invited" && byId.has(String(p.groupId))).map((p) => ({ groupId: String(p.groupId), name: String(byId.get(String(p.groupId))?.name ?? ""), invitedAt: String(p.joinedAt ?? "") }));
    const active = places.filter((p) => p.status !== "invited" && byId.has(String(p.groupId)));
    const rows = await Promise.all(active.map(async (m) => {
      const groupId = String(m.groupId);
      const g = byId.get(groupId)!;
      const last = await db.collection(CHAT_MESSAGES).find({ groupId, deletedAt: { $exists: false } }).sort({ createdAt: -1 }).limit(1).next();
      const unread = m.muted ? 0 : await db.collection(CHAT_MESSAGES).countDocuments({ groupId, senderId: { $ne: me }, deletedAt: { $exists: false }, createdAt: { $gt: String(m.lastReadAt ?? "") } }, { limit: 100 });
      const sealed = last?.sealed ? openMessage(String(last.sealed), groupId, String(last.messageId)) : null;
      let name = String(g.name ?? "");
      if (g.kind === "direct") {
        const other = String((g.pair ?? []).find((id: string) => id !== me) ?? "");
        name = String(m.dmName ?? "") || (other ? "Private chat" : name);
      }
      return {
        groupId, kind: String(g.kind), name, role: String(m.role ?? "member"), muted: Boolean(m.muted), unread,
        canPost: canPost({ isMinor: minor, groupHasStaff: Boolean(g.hasStaff) }),
        last: last ? { senderName: sealed?.n ?? "", preview: sealed?.s ? stickerById(sealed.s)?.glyph ?? "Sticker" : (sealed?.t ?? "").slice(0, 80), createdAt: String(last.createdAt) } : null,
      };
    }));
    rows.sort((a, b) => (b.last?.createdAt ?? "").localeCompare(a.last?.createdAt ?? "") || a.name.localeCompare(b.name));
    return NextResponse.json({ groups: rows, invites, canStartPrivate: canUsePrivateChat(self?.personalInfo?.dateOfBirth), encrypted: chatKeyConfigured() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("GET /api/member/chat/groups:", e);
    return NextResponse.json({ error: "Couldn't load chats" }, { status: 500 });
  }
}

async function POST_handler(request: NextRequest) {
  const me = await chatMemberId();
  if (!me) return noAuth();
  const parsed = CreateGroupBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Validation failed" }, { status: 400 });
  try {
    const db = await getDatabase();
    const members = db.collection("members");
    const mine = await members.findOne({ memberId: me }, { projection: { personalInfo: 1 } });
    if (!canUsePrivateChat(mine?.personalInfo?.dateOfBirth)) return NextResponse.json({ error: "Private chats and your own groups are for people 16 and over." }, { status: 403 });
    const now = new Date().toISOString();
    await ensureMemberGroups(db, me);
    const known = await contactIds(db, me);
    const people = async (ids: string[]) => (await members.find({ memberId: { $in: ids } }, { projection: { memberId: 1, personalInfo: 1 } }).toArray())
      .filter((p) => canUsePrivateChat(p.personalInfo?.dateOfBirth) && known.has(String(p.memberId)) && String(p.memberId) !== me);

    if (parsed.data.kind === "direct") {
      const [other] = await people([parsed.data.memberId]);
      if (!other) return NextResponse.json({ error: "You can only message people 16 or over who are in a chat with you." }, { status: 403 });
      const groupId = directGroupId(me, String(other.memberId));
      await db.collection(CHAT_GROUPS).updateOne({ groupId }, { $setOnInsert: { groupId, kind: "direct", name: "Private chat", pair: [me, String(other.memberId)], hasStaff: true, createdAt: now, createdBy: me } }, { upsert: true });
      for (const [id, nm] of [[me, other], [String(other.memberId), mine]] as const) {
        await db.collection(CHAT_MEMBERS).updateOne({ groupId, memberId: id }, { $setOnInsert: { groupId, memberId: id, joinedAt: now, lastReadAt: now, muted: false }, $set: { role: "member", status: "active", dmName: nameOf(nm, true) } }, { upsert: true });
      }
      return NextResponse.json({ ok: true, groupId });
    }

    const invitees = (await people(parsed.data.memberIds.slice(0, MAX_GROUP_MEMBERS))).map((p) => String(p.memberId));
    const groupId = `grp-${randomUUID()}`;
    await db.collection(CHAT_GROUPS).insertOne({ groupId, kind: "group", name: parsed.data.name, hasStaff: true, createdAt: now, createdBy: me });
    await db.collection(CHAT_MEMBERS).insertOne({ groupId, memberId: me, role: "moderator", status: "active", joinedAt: now, lastReadAt: now, muted: false });
    for (const id of invitees) {
      await db.collection(CHAT_MEMBERS).insertOne({ groupId, memberId: id, role: "member", status: "invited", invitedBy: me, joinedAt: now, lastReadAt: now, muted: false });
    }
    return NextResponse.json({ ok: true, groupId, invited: invitees.length });
  } catch (e) {
    console.error("POST /api/member/chat/groups:", e);
    return NextResponse.json({ error: "Couldn't start that chat" }, { status: 500 });
  }
}
export const POST = auditedRoute(POST_handler);
