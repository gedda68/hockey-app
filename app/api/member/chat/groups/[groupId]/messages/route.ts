/**
 * GET  /api/member/chat/groups/[groupId]/messages — the latest messages in a chat I'm in (decrypted for me); marks it read.
 * POST /api/member/chat/groups/[groupId]/messages — send { text?, stickerId?, replyTo? }.
 *
 * Messages are stored encrypted (see lib/chat/crypto.ts) and are never written as plain text: with no key set, sending is refused.
 */

import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { getDatabase } from "@/lib/mongodb";
import { chatKeyConfigured, sealMessage } from "@/lib/chat/crypto";
import { CHAT_ATTACHMENTS, CHAT_MEMBERS, CHAT_MESSAGES } from "@/lib/chat/groups";
import { MessageBody, RATE_PER_MINUTE, RETENTION_DAYS, canPost, senderLabel } from "@/lib/chat/rules";
import { splitLinks } from "@/lib/chat/links";
import { chatMemberId, membershipOf, noAuth, viewMessage } from "@/lib/chat/server";
import { runAfter } from "@/lib/notifications/runAfter";
import { notifyChatMessage } from "@/lib/chat/notify";
import { isMinor } from "@/lib/access/guardians";

type Ctx = { params: Promise<{ groupId: string }> };
const LIMIT = 80;

export async function GET(_request: NextRequest, { params }: Ctx) {
  const me = await chatMemberId();
  if (!me) return noAuth();
  const { groupId } = await params;
  try {
    const db = await getDatabase();
    const place = await membershipOf(db, groupId, me);
    if (!place) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const rows = await db.collection(CHAT_MESSAGES).find({ groupId }).sort({ createdAt: -1 }).limit(LIMIT).toArray();
    await db.collection(CHAT_MEMBERS).updateOne({ groupId, memberId: me }, { $set: { lastReadAt: new Date().toISOString() } });
    await db.collection("member_notifications").updateMany({ memberId: me, refs: `chat:${groupId}`, readAt: null }, { $set: { readAt: new Date().toISOString() } });
    const profile = await db.collection("members").findOne({ memberId: me }, { projection: { personalInfo: 1 } });
    return NextResponse.json({
      group: { groupId, name: String(place.group.kind === "direct" ? place.member.dmName ?? "Private chat" : place.group.name ?? ""), role: String(place.member.role ?? "member"), muted: Boolean(place.member.muted) },
      canPost: canPost({ isMinor: isMinor(profile?.personalInfo?.dateOfBirth), groupHasStaff: Boolean(place.group.hasStaff) }) && chatKeyConfigured(),
      encrypted: chatKeyConfigured(),
      messages: rows.reverse().map((r) => viewMessage(r, groupId, me)),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("GET chat messages:", e);
    return NextResponse.json({ error: "Couldn't load messages" }, { status: 500 });
  }
}

async function POST_handler(request: NextRequest, { params }: Ctx) {
  const me = await chatMemberId();
  if (!me) return noAuth();
  const { groupId } = await params;
  if (!chatKeyConfigured()) return NextResponse.json({ error: "Chat isn't switched on yet: it needs an encryption key set by the site owner." }, { status: 503 });
  const parsed = MessageBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Validation failed" }, { status: 400 });
  try {
    const db = await getDatabase();
    const place = await membershipOf(db, groupId, me);
    if (!place) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const profile = await db.collection("members").findOne({ memberId: me }, { projection: { personalInfo: 1 } });
    const minor = isMinor(profile?.personalInfo?.dateOfBirth);
    if (!canPost({ isMinor: minor, groupHasStaff: Boolean(place.group.hasStaff) })) {
      return NextResponse.json({ error: "This team chat needs a coach or manager on the team before young players can post." }, { status: 403 });
    }
    const since = new Date(Date.now() - 60_000).toISOString();
    if ((await db.collection(CHAT_MESSAGES).countDocuments({ groupId, senderId: me, createdAt: { $gt: since } }, { limit: RATE_PER_MINUTE + 1 })) >= RATE_PER_MINUTE) {
      return NextResponse.json({ error: "Slow down a little, then try again." }, { status: 429 });
    }
    const { text = "", stickerId, imageId, replyTo } = parsed.data;
    if (imageId) {
      const pic = await db.collection(CHAT_ATTACHMENTS).findOne({ attachmentId: imageId, groupId, uploaderId: me, linked: { $ne: true } }, { projection: { attachmentId: 1 } });
      if (!pic) return NextResponse.json({ error: "That picture isn't available. Add it again." }, { status: 400 });
    }
    const messageId = `msg-${randomUUID()}`;
    const name = senderLabel(profile?.personalInfo?.firstName, profile?.personalInfo?.lastName, minor);
    const body = text.trim();
    const sealed = sealMessage({ t: body, n: name, ...(stickerId ? { s: stickerId } : {}), ...(imageId ? { i: imageId } : {}), ...(body ? { l: splitLinks(body).flatMap((p) => (p.type === "link" ? [{ u: p.url, h: p.host }] : [])) } : {}) }, groupId, messageId);
    const now = new Date();
    await db.collection(CHAT_MESSAGES).insertOne({
      messageId, groupId, senderId: me, sealed, replyTo: replyTo || null, reactions: {},
      createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + RETENTION_DAYS * 86_400_000).toISOString(),
    });
    if (imageId) await db.collection(CHAT_ATTACHMENTS).updateOne({ attachmentId: imageId, groupId }, { $set: { linked: true, messageId } });
    await db.collection(CHAT_MEMBERS).updateOne({ groupId, memberId: me }, { $set: { lastReadAt: now.toISOString() } });
    runAfter(() => notifyChatMessage(db, { groupId, senderId: me }));
    return NextResponse.json({ ok: true, messageId });
  } catch (e) {
    console.error("POST chat message:", e);
    return NextResponse.json({ error: "Couldn't send that" }, { status: 500 });
  }
}
export const POST = auditedRoute(POST_handler);
