// /api/admin/member-protection  (privacy reviewers: association and platform administrators)
//   GET   protections waiting for confirmation, and requests to switch off, with the reasons given
//   POST  { memberId, action: "confirm" | "approve_off" | "decline_off", note }
// Nobody reviews their own protection. Switching off needs a written reason from the reviewer.
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { OFFICERS } from "@/lib/privacy/breach";
import { notifyMember } from "@/lib/exemptions/notify";
import { transition, type Action, type Protection } from "@/lib/members/protection";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function scopeFilter(db: Awaited<ReturnType<typeof dbFor>>, session: { role: string; associationId?: string | null }) {
  if (session.role === "super-admin") return {};
  const clubs = (await db.collection("clubs").find({ parentAssociationId: session.associationId }).project({ id: 1 }).toArray()).map((c) => String(c.id));
  return { "membership.clubId": { $in: clubs } };
}
async function dbFor() { return (await clientPromise).db(dbName()); }

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!(OFFICERS as readonly string[]).includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const db = await dbFor();
  const rows = (await db.collection("members").find({ ...(await scopeFilter(db, session)), $or: [{ "protection.status": "off_requested" }, { "protection.status": "active", "protection.reviewed": { $exists: false } }] }).project({ memberId: 1, personalInfo: 1, protection: 1, "membership.clubId": 1 }).limit(200).toArray()) as Doc[];
  return NextResponse.json({ items: rows.map((m) => ({ memberId: m.memberId, name: `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim(), clubId: m.membership?.clubId, status: m.protection.status, since: m.protection.since, reason: m.protection.reasonKept, offRequest: m.protection.offRequest })) });
}

async function POST_handler(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!(OFFICERS as readonly string[]).includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const b = (await request.json().catch(() => ({}))) as { memberId?: string; action?: string; note?: string };
  if (!["confirm", "approve_off", "decline_off"].includes(b.action ?? "")) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const db = await dbFor();
  const me = await resolveSessionMemberId(db, session);
  const filter = { memberId: b.memberId, ...(await scopeFilter(db, session)) };
  const m = (await db.collection("members").findOne(filter)) as Doc | null;
  if (!m) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  const isSubject = [me, session.userId].includes(m.memberId);
  const t = transition(m.protection as Protection | undefined, b.action as Action, { isSubject, isReviewer: true, note: b.note });
  if (!t.ok) return NextResponse.json({ error: t.error }, { status: 409 });
  const now = new Date().toISOString();
  const by = session.userId;
  if (b.action === "confirm") await db.collection("members").updateOne({ memberId: m.memberId }, { $set: { "protection.reviewed": { by, at: now }, updatedAt: now } });
  else if (b.action === "decline_off") await db.collection("members").updateOne({ memberId: m.memberId }, { $set: { "protection.status": "active", updatedAt: now }, $unset: { "protection.offRequest": "" } });
  else await db.collection("members").updateOne({ memberId: m.memberId }, { $set: { "privacy.protected": false, updatedAt: now }, $unset: { protection: "" } });
  const msg = b.action === "confirm" ? "Your protection has been confirmed." : b.action === "approve_off" ? "Your protection has been switched off, as you asked." : "Your request to switch protection off was not approved. Protection stays on.";
  await notifyMember(db, String(m.memberId), { key: `protect:${m.memberId}:${now}`, title: "Safety protection", message: msg, link: "/admin/my-privacy", type: "protection" });
  return NextResponse.json({ ok: true });
}

export const POST = auditedRoute(POST_handler);
