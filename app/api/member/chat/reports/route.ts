// GET /api/member/chat/reports — open reports about chat messages that I can review (decrypted for me).

import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { openMessage } from "@/lib/chat/crypto";
import { CHAT_GROUPS, CHAT_REPORTS } from "@/lib/chat/groups";
import { reviewableGroups } from "@/lib/chat/reviewers";
import { stickerById } from "@/lib/chat/stickers";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  try {
    const db = await getDatabase();
    const me = session.memberId ? String(session.memberId) : null;
    const reports = await db.collection(CHAT_REPORTS).find({ status: "open" }).sort({ createdAt: -1 }).limit(300).toArray();
    const groups = await db.collection(CHAT_GROUPS).find({ groupId: { $in: [...new Set(reports.map((r) => String(r.groupId)))] } }).toArray();
    const allowed = await reviewableGroups(db, session, me, groups);
    const nameOf = new Map(groups.map((g) => [String(g.groupId), String(g.name ?? "")]));
    const rows = reports.filter((r) => allowed.has(String(r.groupId))).map((r) => {
      const m = r.sealed ? openMessage(String(r.sealed), String(r.groupId), String(r.messageId)) : null;
      return {
        reportId: String(r.reportId), groupId: String(r.groupId), groupName: nameOf.get(String(r.groupId)) ?? "", messageId: String(r.messageId),
        reason: String(r.reason ?? ""), createdAt: String(r.createdAt),
        message: m ? { senderName: m.n, text: m.t, sticker: m.s ? stickerById(m.s)?.glyph ?? null : null, imageId: m.i ?? null } : null,
      };
    });
    return NextResponse.json({ reports: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("GET chat reports:", e);
    return NextResponse.json({ error: "Couldn't load reports" }, { status: 500 });
  }
}
