// PATCH /api/member/privacy/[id]  { action: "withdraw" } — take back your own open request.

import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { applyAction, type Req } from "@/lib/privacy/rules";
import { REQUESTS, notifySubject } from "@/lib/privacy/store";

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { action?: string };
  if (body.action !== "withdraw") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  const memberId = await resolveSessionMemberId(db, session);
  const found = await db.collection(REQUESTS).findOne({ requestId: id, subjectMemberId: memberId });
  if (!memberId || !found) return NextResponse.json({ error: "Request not found" }, { status: 404 });
  // Only a "member" view of the actor: this route never grants administrator powers.
  const applied = applyAction(found as unknown as Req, "withdraw", { userId: session.userId, name: session.name, role: "member", memberId });
  if (!applied.ok) return NextResponse.json({ error: applied.error }, { status: applied.status });
  await db.collection(REQUESTS).updateOne({ requestId: id }, { $set: { ...applied.patch, updatedAt: new Date().toISOString() }, $push: { steps: applied.step } } as never);
  await notifySubject(db, { ...(found as unknown as Req), ...applied.patch } as Req, "withdrawn");
  return NextResponse.json({ ok: true });
}

export const PATCH = auditedRoute(PATCH_handler);
