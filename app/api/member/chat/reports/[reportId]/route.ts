/**
 * PATCH /api/member/chat/reports/[reportId]
 *   { action: "dismiss" }        — nothing to act on
 *   { action: "remove" }         — take the message down (its picture too)
 *   { action: "remove-person" }  — take the message down and remove the sender from the chat
 * The reported message is kept (encrypted) with the report as a record.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { CHAT_ATTACHMENTS, CHAT_GROUPS, CHAT_MEMBERS, CHAT_MESSAGES, CHAT_REPORTS } from "@/lib/chat/groups";
import { reviewableGroups } from "@/lib/chat/reviewers";
import { wouldLeaveNoAdmin } from "@/lib/chat/rules";

const Body = z.object({ action: z.enum(["dismiss", "remove", "remove-person"]) }).strict();

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ reportId: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { reportId } = await params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  const db = await getDatabase();
  const me = session.memberId ? String(session.memberId) : null;
  const report = await db.collection(CHAT_REPORTS).findOne({ reportId, status: "open" });
  if (!report) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const groupId = String(report.groupId);
  const group = await db.collection(CHAT_GROUPS).findOne({ groupId });
  if (!group || !(await reviewableGroups(db, session, me, [group])).has(groupId)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const now = new Date().toISOString();
  const by = me ?? session.userId;
  const action = parsed.data.action;
  if (action !== "dismiss") {
    const msg = await db.collection(CHAT_MESSAGES).findOne({ groupId, messageId: String(report.messageId) });
    if (action === "remove-person" && msg) {
      const senderId = String(msg.senderId);
      const admins = (await db.collection(CHAT_MEMBERS).find({ groupId, role: "moderator", status: { $nin: ["invited", "removed"] } }, { projection: { memberId: 1 } }).toArray()).map((a) => String(a.memberId));
      if (wouldLeaveNoAdmin(admins, senderId)) return NextResponse.json({ error: "That person is the only administrator. Make someone else an administrator first." }, { status: 409 });
      const place = await db.collection(CHAT_MEMBERS).findOne({ groupId, memberId: senderId });
      if (place?.auto) await db.collection(CHAT_MEMBERS).updateOne({ groupId, memberId: senderId }, { $set: { status: "removed", role: "member" } });
      else if (place) await db.collection(CHAT_MEMBERS).deleteOne({ groupId, memberId: senderId });
    }
    await db.collection(CHAT_MESSAGES).updateOne({ groupId, messageId: String(report.messageId) }, { $set: { deletedAt: now, deletedBy: by, sealed: "", reactions: {} } });
    await db.collection(CHAT_ATTACHMENTS).deleteMany({ groupId, messageId: String(report.messageId) });
  }
  await db.collection(CHAT_REPORTS).updateOne({ reportId }, { $set: { status: action === "dismiss" ? "dismissed" : "actioned", action, resolvedBy: by, resolvedAt: now } });
  return NextResponse.json({ ok: true });
}
export const PATCH = auditedRoute(PATCH_handler);
