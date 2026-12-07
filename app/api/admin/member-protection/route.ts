// /api/admin/member-protection  (privacy reviewers: association and platform administrators)
//   GET   protections waiting for confirmation, and requests to switch off, with the reasons given
//   POST  { memberId, action: "confirm" | "approve_off" | "decline_off", note }
// Nobody reviews their own protection. Switching off needs a written reason from the reviewer.
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { OFFICERS } from "@/lib/privacy/breach";
import { notifyMember } from "@/lib/exemptions/notify";
import { ORDERS } from "@/lib/protection/server";
import { canLift, validateRecord, type Order } from "@/lib/protection/orders";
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
  const protectedIds = (await db.collection("members").find({ ...(await scopeFilter(db, session)), "privacy.protected": true }).project({ memberId: 1 }).limit(2000).toArray()).map((m) => String(m.memberId));
  const orders = (await db.collection(ORDERS).find({ protectedMemberId: { $in: protectedIds } }).sort({ recordedAt: -1 }).limit(300).toArray()) as unknown as Order[];
  const names = new Map((await db.collection("members").find({ memberId: { $in: [...new Set(orders.flatMap((o) => [o.protectedMemberId, o.restrainedMemberId]))] } }).project({ memberId: 1, personalInfo: 1 }).toArray()).map((m) => [String(m.memberId), `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim()]));
  return NextResponse.json({ orders: orders.map(({ ...o }) => { delete (o as { _id?: unknown })._id; return { ...o, protectedName: names.get(o.protectedMemberId), restrainedName: names.get(o.restrainedMemberId) }; }), items: rows.map((m) => ({ memberId: m.memberId, name: `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim(), clubId: m.membership?.clubId, status: m.protection.status, since: m.protection.since, reason: m.protection.reasonKept, offRequest: m.protection.offRequest })) });
}

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("incidents", "POST");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!(OFFICERS as readonly string[]).includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const b = (await request.json().catch(() => ({}))) as { memberId?: string; action?: string; note?: string; restrainedMemberId?: string; reference?: string; from?: string; to?: string; orderId?: string };
  if (b.action === "record_order" || b.action === "lift_order") return handleOrder(session, b);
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

async function handleOrder(session: NonNullable<Awaited<ReturnType<typeof getSession>>>, b: { memberId?: string; action?: string; note?: string; restrainedMemberId?: string; reference?: string; from?: string; to?: string; orderId?: string }) {
  const db = await dbFor();
  const me = await resolveSessionMemberId(db, session);
  const mine = [me, session.userId].filter(Boolean) as string[];
  const now = new Date().toISOString();
  if (b.action === "record_order") {
    const bad = validateRecord({ protectedMemberId: b.memberId, restrainedMemberId: b.restrainedMemberId, reference: b.reference, from: b.from, to: b.to });
    if (bad) return NextResponse.json({ error: bad }, { status: 400 });
    const prot = (await db.collection("members").findOne({ memberId: b.memberId, ...(await scopeFilter(db, session)) })) as Doc | null;
    if (!prot) return NextResponse.json({ error: "Member not found" }, { status: 404 });
    if (prot.privacy?.protected !== true) return NextResponse.json({ error: "Switch on safety protection for this member first" }, { status: 409 });
    const other = await db.collection("members").findOne({ memberId: b.restrainedMemberId });
    if (!other) return NextResponse.json({ error: "The named person isn't a member" }, { status: 404 });
    if (mine.includes(String(b.memberId)) || mine.includes(String(b.restrainedMemberId))) return NextResponse.json({ error: "You can't record an order that names you" }, { status: 403 });
    const dup = await db.collection(ORDERS).findOne({ status: "active", protectedMemberId: b.memberId, restrainedMemberId: b.restrainedMemberId });
    if (dup) return NextResponse.json({ error: "That order is already recorded" }, { status: 409 });
    const order: Order = { orderId: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, protectedMemberId: String(b.memberId), restrainedMemberId: String(b.restrainedMemberId), reference: String(b.reference).trim().slice(0, 200), status: "active", ...(b.from ? { from: b.from } : {}), ...(b.to ? { to: b.to } : {}), ...(b.note ? { note: String(b.note).slice(0, 1000) } : {}), recordedBy: session.userId, recordedAt: now };
    await db.collection(ORDERS).insertOne({ ...order });
    // Placements made before the order existed: reported, not undone, so the reviewer can sort them out.
    const rosters = (await db.collection("teamRosters").find({ "teams.players": { $exists: true } }).project({ id: 1, clubId: 1, teams: 1, season: 1 }).toArray()) as Doc[];
    const existing = rosters.flatMap((r) => (r.teams ?? []).filter((t: Doc) => { const ids = (t.players ?? []).map((x: Doc) => String(x.memberId ?? x.playerId ?? x.id)); return ids.includes(order.protectedMemberId) && ids.includes(order.restrainedMemberId); }).map((t: Doc) => ({ rosterId: r.id, clubId: r.clubId, season: r.season, team: t.name })));
    return NextResponse.json({ ok: true, order, existingPlacements: existing }, { status: 201 });
  }
  const order = (await db.collection(ORDERS).findOne({ orderId: b.orderId })) as unknown as Order | null;
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  const inScope = await db.collection("members").findOne({ memberId: order.protectedMemberId, ...(await scopeFilter(db, session)) });
  if (!inScope) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (mine.includes(order.protectedMemberId) || mine.includes(order.restrainedMemberId)) return NextResponse.json({ error: "You can't lift an order that names you" }, { status: 403 });
  const why = canLift(order, session.userId, b.note);
  if (why) return NextResponse.json({ error: why }, { status: 409 });
  await db.collection(ORDERS).updateOne({ orderId: order.orderId }, { $set: { status: "lifted", lifted: { by: session.userId, at: now, note: String(b.note).trim().slice(0, 1000) } } });
  return NextResponse.json({ ok: true });
}

export const POST = auditedRoute(POST_handler);
