/**
 * GET/PUT/DELETE /api/admin/sponsor-bookings?scopeType=club|association&scopeId=
 * Booked sponsor placements for the club or association the signed-in person runs: dates, where the sponsor appears,
 * the shows agreed, and (on GET) how many have been delivered so far.
 */
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { Permission } from "@/lib/types/roles";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { resolveClubByIdOrSlug } from "@/lib/volunteerDuty/resolveClub";
import { PARTNER_STRIP_CLICK_COLLECTION, utcDayString } from "@/lib/analytics/partnerStripClick";
import { auditedExport } from "@/lib/audit/auditedExport";
import { BookingInput, deliveryDetail, deliveryOf, toBooking, type Booking } from "@/lib/sponsors/bookings";
import { scheduleFrom } from "@/lib/sponsors/schedule";
import { renderProofOfDelivery } from "@/lib/sponsors/proofHtml";
import type { DailyRow } from "@/lib/sponsors/report";

const CLUB_PERMS: Permission[] = ["club.edit", "club.members"];
const ASSOC_PERMS: Permission[] = ["association.settings", "association.edit"];
const COLLECTION = "sponsor_bookings";

/** Copies the display-controlling bookings onto the club or association, where every sponsor list reads them from. */
async function syncSchedule(db: import("mongodb").Db, scopeType: "club" | "association", scopeId: string) {
  const live = (await db.collection(COLLECTION).find({ scopeType, scopeId, cancelled: { $ne: true } }).limit(500).toArray()) as unknown as Booking[];
  const partnerSchedule = scheduleFrom(live);
  if (scopeType === "club") await db.collection("clubs").updateOne({ $or: [{ id: scopeId }, { clubId: scopeId }] }, { $set: { partnerSchedule } });
  else await db.collection("associations").updateOne({ associationId: scopeId }, { $set: { partnerSchedule } });
}

/** Who is asking, which club or association, and are they allowed. Returns a response when not. */
async function scopeOf(request: NextRequest) {
  const session = await getSession();
  if (!session) return { response: NextResponse.json({ error: "Authentication required" }, { status: 401 }) } as const;
  const q = request.nextUrl.searchParams;
  const scopeType = q.get("scopeType") === "association" ? "association" : q.get("scopeType") === "club" ? "club" : session.clubId || session.clubSlug ? "club" : "association";
  const ref = String(q.get("scopeId") || (scopeType === "club" ? session.clubId || session.clubSlug : session.associationId) || "").trim();
  if (!ref) return { response: NextResponse.json({ error: "No club or association" }, { status: 400 }) } as const;
  const perm = await requireAnyPermission(request, scopeType === "club" ? CLUB_PERMS : ASSOC_PERMS);
  if (perm.response) return { response: perm.response } as const;
  const scope = await requireResourceAccess(request, scopeType, ref);
  if (scope.response) return { response: scope.response } as const;
  const db = await getDatabase();
  let id = ref, name = ref, ids = [ref];
  if (scopeType === "club") {
    const club = await resolveClubByIdOrSlug(db, ref);
    if (!club) return { response: NextResponse.json({ error: "Club not found" }, { status: 404 }) } as const;
    id = club.clubId; name = club.name; ids = [club.clubId, ref];
  } else {
    const a = await db.collection("associations").findOne({ associationId: ref }, { projection: { name: 1 } });
    if (!a) return { response: NextResponse.json({ error: "Association not found" }, { status: 404 }) } as const;
    name = String(a.name ?? ref);
  }
  return { db, scopeType, scopeId: id, ids, name } as const;
}

async function GET_handler(request: NextRequest) {
  try {
    const denied = await areaGuard("comms", "GET");
    if (denied) return denied;
    const s = await scopeOf(request);
    if ("response" in s) return s.response;
    const docs = await s.db.collection(COLLECTION).find({ scopeType: s.scopeType, scopeId: s.scopeId }).sort({ startDate: -1 }).limit(500).toArray();
    const bookings = docs as unknown as Booking[];
    const today = utcDayString(new Date());
    let rows: DailyRow[] = [];
    if (bookings.length) {
      const from = bookings.reduce((m, b) => (b.startDate < m ? b.startDate : m), bookings[0]!.startDate);
      rows = (await s.db.collection(PARTNER_STRIP_CLICK_COLLECTION)
        .find({ scopeType: s.scopeType, scopeId: { $in: s.ids }, day: { $gte: from, $lte: today }, partnerRef: { $in: bookings.map((b) => b.partnerRef) } }, { projection: { partnerRef: 1, day: 1, source: 1, clicks: 1, impressions: 1 } })
        .limit(60000).toArray()) as unknown as DailyRow[];
    }
    // ?format=html&bookingId= : the one-page proof of delivery to send or print.
    if (request.nextUrl.searchParams.get("format") === "html") {
      const b = bookings.find((x) => x.bookingId === request.nextUrl.searchParams.get("bookingId"));
      if (!b) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
      const color = s.scopeType === "club"
        ? (await s.db.collection("clubs").findOne({ $or: [{ id: s.scopeId }, { clubId: s.scopeId }] }, { projection: { branding: 1, primaryColor: 1 } }) as { branding?: { primaryColor?: string }; primaryColor?: string } | null)
        : (await s.db.collection("associations").findOne({ associationId: s.scopeId }, { projection: { branding: 1 } }) as { branding?: { primaryColor?: string } } | null);
      const html = renderProofOfDelivery({ orgName: s.name, booking: b, delivery: deliveryDetail(b, rows, today), color: color?.branding?.primaryColor ?? (color as { primaryColor?: string } | null)?.primaryColor, generatedAt: new Date() });
      return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }
    return NextResponse.json({
      org: { name: s.name, type: s.scopeType, id: s.scopeId },
      today,
      bookings: bookings.map((b) => ({ ...b, _id: undefined, delivery: deliveryOf(b, rows, today) })),
    });
  } catch (e) {
    console.error("sponsor bookings GET:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

async function PUT_handler(request: NextRequest) {
  try {
    const denied = await areaGuard("comms", "PUT");
    if (denied) return denied;
    const s = await scopeOf(request);
    if ("response" in s) return s.response;
    const parsed = BookingInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the details" }, { status: 400 });
    const now = new Date();
    const col = s.db.collection(COLLECTION);
    if (parsed.data.bookingId) {
      const r = await col.updateOne({ bookingId: parsed.data.bookingId, scopeType: s.scopeType, scopeId: s.scopeId }, { $set: { ...toBooking(parsed.data, parsed.data.bookingId), updatedAt: now } });
      if (!r.matchedCount) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
      await syncSchedule(s.db, s.scopeType, s.scopeId);
      return NextResponse.json({ ok: true, bookingId: parsed.data.bookingId });
    }
    const bookingId = randomUUID();
    await col.insertOne({ ...toBooking(parsed.data, bookingId), scopeType: s.scopeType, scopeId: s.scopeId, createdAt: now, updatedAt: now });
    await syncSchedule(s.db, s.scopeType, s.scopeId);
    return NextResponse.json({ ok: true, bookingId }, { status: 201 });
  } catch (e) {
    console.error("sponsor bookings PUT:", e);
    return NextResponse.json({ error: "Failed to save" }, { status: 500 });
  }
}

/** Cancelling keeps the record (and what was delivered) but stops it counting as a live booking. */
async function DELETE_handler(request: NextRequest) {
  try {
    const denied = await areaGuard("comms", "DELETE");
    if (denied) return denied;
    const s = await scopeOf(request);
    if ("response" in s) return s.response;
    const bookingId = String(request.nextUrl.searchParams.get("bookingId") ?? "").trim();
    if (!bookingId) return NextResponse.json({ error: "bookingId required" }, { status: 400 });
    const r = await s.db.collection(COLLECTION).updateOne({ bookingId, scopeType: s.scopeType, scopeId: s.scopeId }, { $set: { cancelled: true, updatedAt: new Date() } });
    if (!r.matchedCount) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    await syncSchedule(s.db, s.scopeType, s.scopeId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("sponsor bookings DELETE:", e);
    return NextResponse.json({ error: "Failed to cancel" }, { status: 500 });
  }
}

export const GET = auditedExport(GET_handler, { report: "sponsor-proof-of-delivery", label: "Sponsor proof of delivery", level: "counts" });
export const PUT = auditedRoute(PUT_handler);
export const DELETE = auditedRoute(DELETE_handler);
