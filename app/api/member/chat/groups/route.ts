// GET /api/member/chat/groups — the chats I'm in, with unread counts and the latest message.

import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { chatKeyConfigured, openMessage } from "@/lib/chat/crypto";
import { CHAT_GROUPS, CHAT_MEMBERS, CHAT_MESSAGES, ensureMemberGroups } from "@/lib/chat/groups";
import { canPost } from "@/lib/chat/rules";
import { stickerById } from "@/lib/chat/stickers";
import { chatMemberId, noAuth } from "@/lib/chat/server";

export async function GET() {
  const me = await chatMemberId();
  if (!me) return noAuth();
  try {
    const db = await getDatabase();
    const { wanted, minor } = await ensureMemberGroups(db, me);
    const ids = wanted.map((w) => w.groupId);
    const [groups, mine] = await Promise.all([
      db.collection(CHAT_GROUPS).find({ groupId: { $in: ids } }).toArray(),
      db.collection(CHAT_MEMBERS).find({ memberId: me, groupId: { $in: ids } }).toArray(),
    ]);
    const rows = await Promise.all(wanted.map(async (w) => {
      const g = groups.find((x) => x.groupId === w.groupId);
      const m = mine.find((x) => x.groupId === w.groupId);
      const last = await db.collection(CHAT_MESSAGES).find({ groupId: w.groupId, deletedAt: { $exists: false } }).sort({ createdAt: -1 }).limit(1).next();
      const unread = m?.muted ? 0 : await db.collection(CHAT_MESSAGES).countDocuments({ groupId: w.groupId, senderId: { $ne: me }, deletedAt: { $exists: false }, createdAt: { $gt: String(m?.lastReadAt ?? "") } }, { limit: 100 });
      const sealed = last?.sealed ? openMessage(String(last.sealed), w.groupId, String(last.messageId)) : null;
      return {
        groupId: w.groupId, kind: w.kind, name: String(g?.name ?? w.name), role: w.role, muted: Boolean(m?.muted), unread,
        canPost: canPost({ isMinor: minor, groupHasStaff: Boolean(g?.hasStaff) }),
        last: last ? { senderName: sealed?.n ?? "", preview: sealed?.s ? stickerById(sealed.s)?.glyph ?? "Sticker" : (sealed?.t ?? "").slice(0, 80), createdAt: String(last.createdAt) } : null,
      };
    }));
    rows.sort((a, b) => (b.last?.createdAt ?? "").localeCompare(a.last?.createdAt ?? "") || a.name.localeCompare(b.name));
    return NextResponse.json({ groups: rows, encrypted: chatKeyConfigured() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("GET /api/member/chat/groups:", e);
    return NextResponse.json({ error: "Couldn't load chats" }, { status: 500 });
  }
}
