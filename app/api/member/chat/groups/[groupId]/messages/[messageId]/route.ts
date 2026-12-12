/**
 * PATCH /api/member/chat/groups/[groupId]/messages/[messageId]
 *   { action: "react", emoji }   — add or remove my reaction
 *   { action: "delete" }         — remove a message (mine, or any in a chat I moderate); its text is wiped
 *   { action: "report", reason } — tell the coaches and administrators about a message
 */

import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { getDatabase } from "@/lib/mongodb";
import { CHAT_ATTACHMENTS, CHAT_MESSAGES, CHAT_REPORTS } from "@/lib/chat/groups";
import { runAfter } from "@/lib/notifications/runAfter";
import { notifyChatReport } from "@/lib/chat/notify";
import { PatchBody, canModerate, isAllowedEmoji, toggleReaction } from "@/lib/chat/rules";
import { chatMemberId, membershipOf, noAuth } from "@/lib/chat/server";

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ groupId: string; messageId: string }> }) {
  const me = await chatMemberId();
  if (!me) return noAuth();
  const { groupId, messageId } = await params;
  const parsed = PatchBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  try {
    const db = await getDatabase();
    const place = await membershipOf(db, groupId, me);
    if (!place) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const col = db.collection(CHAT_MESSAGES);
    const msg = await col.findOne({ groupId, messageId });
    if (!msg || msg.deletedAt) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const a = parsed.data;
    const now = new Date().toISOString();

    if (a.action === "react") {
      if (!isAllowedEmoji(a.emoji)) return NextResponse.json({ error: "That emoji isn't available" }, { status: 400 });
      await col.updateOne({ groupId, messageId }, { $set: { reactions: toggleReaction(msg.reactions, a.emoji, me) } });
      return NextResponse.json({ ok: true });
    }
    if (a.action === "delete") {
      if (String(msg.senderId) !== me && !canModerate(place.member.role)) return NextResponse.json({ error: "Only the sender or a coach/manager can remove this." }, { status: 403 });
      await col.updateOne({ groupId, messageId }, { $set: { deletedAt: now, deletedBy: me, sealed: "", reactions: {} } });
      await db.collection(CHAT_ATTACHMENTS).deleteMany({ groupId, messageId });
      return NextResponse.json({ ok: true });
    }
    const reportId = `rep-${randomUUID()}`;
    await db.collection(CHAT_REPORTS).insertOne({ reportId, groupId, messageId, reportedBy: me, reason: a.reason ?? "", sealed: String(msg.sealed ?? ""), status: "open", createdAt: now });
    await col.updateOne({ groupId, messageId }, { $set: { reported: true } });
    runAfter(() => notifyChatReport(db, { groupId, reportId }));
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("PATCH chat message:", e);
    return NextResponse.json({ error: "Couldn't do that" }, { status: 500 });
  }
}
export const PATCH = auditedRoute(PATCH_handler);
