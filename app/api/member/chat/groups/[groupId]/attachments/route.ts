/**
 * POST /api/member/chat/groups/[groupId]/attachments — multipart `file`: a picture to send in this chat.
 * The picture is checked by its bytes (JPEG, PNG, WebP or GIF, up to 3 MB), encrypted, and stored. It is sent by then
 * posting a message with { imageId }. Pictures are only readable by people in the chat.
 */

import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { getDatabase } from "@/lib/mongodb";
import { chatKeyConfigured, encryptBytes } from "@/lib/chat/crypto";
import { CHAT_ATTACHMENTS } from "@/lib/chat/groups";
import { MAX_IMAGE_BYTES, sniffImage } from "@/lib/chat/images";
import { RETENTION_DAYS, canPost } from "@/lib/chat/rules";
import { chatMemberId, membershipOf, noAuth } from "@/lib/chat/server";
import { isMinor } from "@/lib/access/guardians";

const PER_HOUR = 30;

async function POST_handler(request: NextRequest, { params }: { params: Promise<{ groupId: string }> }) {
  const me = await chatMemberId();
  if (!me) return noAuth();
  const { groupId } = await params;
  if (!chatKeyConfigured()) return NextResponse.json({ error: "Chat isn't switched on yet: it needs an encryption key set by the site owner." }, { status: 503 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") return NextResponse.json({ error: "Choose a picture" }, { status: 400 });
  if (file.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "That picture is too big. Pictures can be up to 3 MB." }, { status: 413 });
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = sniffImage(bytes);
  if (!mime) return NextResponse.json({ error: "Only JPEG, PNG, WebP or GIF pictures can be sent." }, { status: 415 });
  try {
    const db = await getDatabase();
    const place = await membershipOf(db, groupId, me);
    if (!place) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const profile = await db.collection("members").findOne({ memberId: me }, { projection: { personalInfo: 1 } });
    if (!canPost({ isMinor: isMinor(profile?.personalInfo?.dateOfBirth), groupHasStaff: Boolean(place.group.hasStaff) })) return NextResponse.json({ error: "You can't post in this chat yet" }, { status: 403 });
    const since = new Date(Date.now() - 3_600_000).toISOString();
    if ((await db.collection(CHAT_ATTACHMENTS).countDocuments({ uploaderId: me, createdAt: { $gt: since } }, { limit: PER_HOUR + 1 })) >= PER_HOUR) {
      return NextResponse.json({ error: "That's a lot of pictures. Try again a little later." }, { status: 429 });
    }
    const attachmentId = `att-${randomUUID()}`;
    const now = new Date();
    await db.collection(CHAT_ATTACHMENTS).insertOne({
      attachmentId, groupId, uploaderId: me, mime, size: bytes.length, data: encryptBytes(bytes, groupId, attachmentId), linked: false,
      createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + RETENTION_DAYS * 86_400_000).toISOString(),
    });
    return NextResponse.json({ ok: true, attachmentId });
  } catch (e) {
    console.error("POST chat attachment:", e);
    return NextResponse.json({ error: "Couldn't add that picture" }, { status: 500 });
  }
}
export const POST = auditedRoute(POST_handler);
