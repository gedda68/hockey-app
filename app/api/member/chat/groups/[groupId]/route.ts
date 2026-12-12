// PATCH /api/member/chat/groups/[groupId] — { muted: boolean }: switch a chat's badge and alerts off or on for me.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { getDatabase } from "@/lib/mongodb";
import { CHAT_MEMBERS } from "@/lib/chat/groups";
import { chatMemberId, membershipOf, noAuth } from "@/lib/chat/server";

const Body = z.object({ muted: z.boolean() }).strict();

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ groupId: string }> }) {
  const me = await chatMemberId();
  if (!me) return noAuth();
  const { groupId } = await params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  const db = await getDatabase();
  if (!(await membershipOf(db, groupId, me))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await db.collection(CHAT_MEMBERS).updateOne({ groupId, memberId: me }, { $set: { muted: parsed.data.muted } });
  return NextResponse.json({ ok: true });
}
export const PATCH = auditedRoute(PATCH_handler);
