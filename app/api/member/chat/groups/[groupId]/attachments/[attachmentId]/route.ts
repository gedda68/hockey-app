// GET /api/member/chat/groups/[groupId]/attachments/[attachmentId] — a picture from a chat I'm in, decrypted for me.

import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { decryptBytes } from "@/lib/chat/crypto";
import { CHAT_ATTACHMENTS } from "@/lib/chat/groups";
import { chatMemberId, membershipOf, noAuth } from "@/lib/chat/server";

export async function GET(_r: NextRequest, { params }: { params: Promise<{ groupId: string; attachmentId: string }> }) {
  const me = await chatMemberId();
  if (!me) return noAuth();
  const { groupId, attachmentId } = await params;
  try {
    const db = await getDatabase();
    if (!(await membershipOf(db, groupId, me))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const doc = await db.collection(CHAT_ATTACHMENTS).findOne({ attachmentId, groupId, linked: true });
    if (!doc?.data) return NextResponse.json({ error: "Not found" }, { status: 404 });
    // Stored as a BSON Binary (its bytes are in .buffer); a plain Buffer is accepted too.
    const d = doc.data as Buffer | { buffer?: unknown };
    const raw = Buffer.isBuffer(d) ? d : Buffer.from((d.buffer instanceof Uint8Array ? d.buffer : (d as unknown as Uint8Array)));
    const bytes = decryptBytes(raw, groupId, attachmentId);
    return new NextResponse(new Uint8Array(bytes), {
      headers: { "Content-Type": String(doc.mime), "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600", "Content-Disposition": "inline", "Content-Security-Policy": "default-src 'none'; sandbox" },
    });
  } catch (e) {
    console.error("GET chat attachment:", e);
    return NextResponse.json({ error: "Couldn't load that picture" }, { status: 500 });
  }
}
