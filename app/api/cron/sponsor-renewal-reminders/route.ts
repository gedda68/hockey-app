/**
 * GET /api/cron/sponsor-renewal-reminders
 *
 * Tells a club's or association's administrators (and the sponsor's own contact, when one was entered) that a booked sponsor
 * placement is ending: once within a month, and again within a week. Deduped per booking, reminder and address in
 * reminder_log { type: "sponsor_renewal" }.
 *
 * Query: ?secret=CRON_SECRET (or Bearer) · ?dryRun=true
 */

import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { sendEmail, APP_URL } from "@/lib/email/client";
import { PARTNER_STRIP_CLICK_COLLECTION, utcDayString } from "@/lib/analytics/partnerStripClick";
import { deliveryDetail, type Booking } from "@/lib/sponsors/bookings";
import { adminEmailsForScope, adminRenewalEmail, dueWindow, sponsorRenewalEmail } from "@/lib/sponsors/renewal";
import type { DailyRow } from "@/lib/sponsors/report";
import { loggedCron } from "@/lib/health/cronLog";

function authorized(request: NextRequest): boolean {
  const secret = String(process.env.CRON_SECRET ?? "").trim();
  if (!secret) return false;
  const auth = request.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  return bearer === secret || (request.nextUrl.searchParams.get("secret") ?? "") === secret;
}

type Stored = Booking & { scopeType: "club" | "association"; scopeId: string };

async function GET_handler(request: NextRequest) {
  if (!String(process.env.CRON_SECRET ?? "").trim()) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const dryRun = request.nextUrl.searchParams.get("dryRun") === "true";
  const db = await getDatabase();
  const now = new Date();
  const today = utcDayString(now);
  const horizon = utcDayString(new Date(now.getTime() + 30 * 86400_000));

  const bookings = (await db.collection("sponsor_bookings").find({ cancelled: { $ne: true }, endDate: { $gte: today, $lte: horizon } }).limit(1000).toArray()) as unknown as Stored[];
  const out = { bookings: bookings.length, sent: 0, skipped: 0, failed: 0 };
  const orgNames = new Map<string, string>();

  for (const b of bookings) {
    const window = dueWindow(b, today);
    if (!window) continue;
    const key = `${b.scopeType}:${b.scopeId}`;
    if (!orgNames.has(key)) {
      const doc = b.scopeType === "club"
        ? await db.collection("clubs").findOne({ $or: [{ id: b.scopeId }, { clubId: b.scopeId }] }, { projection: { name: 1 } })
        : await db.collection("associations").findOne({ associationId: b.scopeId }, { projection: { name: 1, fullName: 1 } });
      orgNames.set(key, String((doc as { fullName?: string; name?: string } | null)?.fullName ?? (doc as { name?: string } | null)?.name ?? b.scopeId));
    }
    const orgName = orgNames.get(key)!;
    const rows = (await db.collection(PARTNER_STRIP_CLICK_COLLECTION)
      .find({ scopeType: b.scopeType, scopeId: b.scopeId, partnerRef: b.partnerRef, day: { $gte: b.startDate, $lte: today } }, { projection: { partnerRef: 1, day: 1, source: 1, clicks: 1, impressions: 1 } })
      .limit(5000).toArray()) as unknown as DailyRow[];
    const delivery = deliveryDetail(b, rows, today);

    const admin = adminRenewalEmail({ orgName, booking: b, delivery, window, appUrl: APP_URL });
    const sponsor = sponsorRenewalEmail({ orgName, booking: b, delivery, window });
    const targets = [
      ...(await adminEmailsForScope(db, b.scopeType, [b.scopeId])).map((email) => ({ email, mail: admin, who: "admin" })),
      ...(b.contactEmail && b.emailSponsor !== false ? [{ email: b.contactEmail, mail: sponsor, who: "sponsor" }] : []),
    ];
    const done = new Set((await db.collection("reminder_log").find({ type: "sponsor_renewal", bookingId: b.bookingId, window, email: { $in: targets.map((t) => t.email) } }, { projection: { email: 1 } }).toArray()).map((l) => String(l.email)));

    for (const t of targets) {
      if (done.has(t.email)) { out.skipped++; continue; }
      done.add(t.email); // an address that is both an admin and the contact gets one
      if (dryRun) { out.sent++; continue; }
      const r = await sendEmail({ to: t.email, subject: t.mail.subject, html: t.mail.html, text: t.mail.text }).catch(() => ({ success: false }));
      if (!r.success) { out.failed++; continue; }
      out.sent++;
      await db.collection("reminder_log").insertOne({ type: "sponsor_renewal", bookingId: b.bookingId, window, email: t.email, who: t.who, createdAt: now.toISOString() });
    }
  }
  return NextResponse.json({ ok: true, dryRun, today, ...out });
}

export const GET = loggedCron("sponsor-renewal-reminders", GET_handler);
