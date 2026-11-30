// /api/member/protection
//   GET   your protection status, and your children's (as their guardian)
//   POST  { action: "enable" | "request_off", note, childId? }
// Switching on is immediate; a reviewer then confirms it. Switching off needs a reviewer's approval.
// The reason is kept for reviewers only.
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { guardianIdsFor, childrenOf } from "@/lib/access/guardians";
import { transition, type Action, type Protection } from "@/lib/members/protection";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const mine = (m: Doc) => ({ memberId: m.memberId, name: `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim(), protected: m.privacy?.protected === true, status: (m.protection as Protection | undefined)?.status ?? null, since: m.protection?.since ?? null, reviewed: !!m.protection?.reviewed });

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  const me = await resolveSessionMemberId(db, session);
  if (!me) return NextResponse.json({ people: [] });
  const self = (await db.collection("members").findOne({ memberId: me })) as Doc | null;
  const kids = (await childrenOf(db, me)) as Doc[];
  return NextResponse.json({ people: [...(self ? [{ ...mine(self), self: true }] : []), ...kids.map((k) => ({ ...mine(k), self: false }))] });
}

async function POST_handler(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  const me = await resolveSessionMemberId(db, session);
  const b = (await request.json().catch(() => ({}))) as { action?: string; note?: string; childId?: string };
  if (!me) return NextResponse.json({ error: "No member record is linked to this login" }, { status: 400 });
  if (b.action !== "enable" && b.action !== "request_off") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const targetId = b.childId && b.childId !== me ? b.childId : me;
  const target = (await db.collection("members").findOne({ memberId: targetId })) as Doc | null;
  if (!target) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  if (targetId !== me && !(await guardianIdsFor(db, target)).includes(me)) return NextResponse.json({ error: "You aren't recorded as this person's guardian" }, { status: 403 });
  const t = transition(target.protection as Protection | undefined, b.action as Action, { isSubject: true, isReviewer: false, note: b.note });
  if (!t.ok) return NextResponse.json({ error: t.error }, { status: 409 });
  const now = new Date().toISOString();
  if (b.action === "enable") {
    await db.collection("members").updateOne({ memberId: targetId }, { $set: { "privacy.protected": true, protection: { status: "active", since: now, reasonKept: String(b.note).trim().slice(0, 1000), requestedBy: me }, updatedAt: now } });
  } else {
    await db.collection("members").updateOne({ memberId: targetId }, { $set: { "protection.status": "off_requested", "protection.offRequest": { note: String(b.note).trim().slice(0, 1000), by: me, at: now }, updatedAt: now } });
  }
  return NextResponse.json({ ok: true, status: b.action === "enable" ? "active" : "off_requested" });
}

export const POST = auditedRoute(POST_handler);
