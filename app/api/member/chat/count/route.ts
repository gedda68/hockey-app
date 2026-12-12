// GET /api/member/chat/count — my unread chat messages (muted chats not counted). The menu asks every 45 seconds.

import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { CHAT_MEMBERS, CHAT_MESSAGES } from "@/lib/chat/groups";
import { chatMemberId } from "@/lib/chat/server";

export async function GET() {
  const me = await chatMemberId();
  if (!me) return NextResponse.json({ count: 0 }, { status: 401 });
  try {
    const db = await getDatabase();
    const mine = await db.collection(CHAT_MEMBERS).find({ memberId: me, muted: { $ne: true }, status: { $nin: ["invited", "removed"] } }, { projection: { groupId: 1, lastReadAt: 1 } }).limit(100).toArray();
    const counts = await Promise.all(mine.map((m) => db.collection(CHAT_MESSAGES).countDocuments({ groupId: m.groupId, senderId: { $ne: me }, deletedAt: { $exists: false }, createdAt: { $gt: String(m.lastReadAt ?? "") } }, { limit: 100 })));
    const invites = await db.collection(CHAT_MEMBERS).countDocuments({ memberId: me, status: "invited" }, { limit: 50 });
    return NextResponse.json({ count: Math.min(counts.reduce((a, b) => a + b, 0) + invites, 999) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("GET /api/member/chat/count:", e);
    return NextResponse.json({ count: 0 }, { status: 500 });
  }
}
