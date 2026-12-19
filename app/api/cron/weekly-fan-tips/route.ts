/**
 * Weekly fan tips email (B3). Secure with CRON_SECRET (Authorization: Bearer or ?secret=).
 */

import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { sendWeeklyFanTipsEmail } from "@/lib/email/weeklyFanTipsDigest";
import { logDelivery } from "@/lib/notifications/deliveryLog";
import { memberPrimaryEmail, normalizeFanPreferences } from "@/lib/member/fanPreferences";
import { loggedCron } from "@/lib/health/cronLog";

function authorizeCron(request: NextRequest): boolean {
  const secret = String(process.env.CRON_SECRET ?? "").trim();
  if (!secret) return false;
  const auth = request.headers.get("authorization");
  const bearer = auth?.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const qp = request.nextUrl.searchParams.get("secret");
  return bearer === secret || qp === secret;
}

async function GET_handler(request: NextRequest) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!String(process.env.CRON_SECRET ?? "").trim()) {
    return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  }

  const db = await getDatabase();
  const rows = await db
    .collection("members")
    .find(
      { "fanPreferences.weeklyTipsEmail": true, marketingOptOut: { $exists: false }, processingRestricted: { $exists: false } },
      { projection: { fanPreferences: 1, contact: 1, personalInfo: 1, memberId: 1, clubId: 1 } },
    )
    .limit(2000)
    .toArray();

  // One key per run date, so the delivery log can show what went out in each weekly run.
  const weekKey = `fan-tips-${new Date().toISOString().slice(0, 10)}`;
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const m of rows) {
    const fp = normalizeFanPreferences((m as { fanPreferences?: unknown }).fanPreferences);
    if (!fp.weeklyTipsEmail) {
      skipped++;
      continue;
    }
    const to = memberPrimaryEmail(m as Record<string, unknown>);
    if (!to) {
      skipped++;
      continue;
    }
    const rec = m as { personalInfo?: { displayName?: string } };
    const displayName = String(rec.personalInfo?.displayName ?? "there").trim() || "there";
    const ok = await sendWeeklyFanTipsEmail(to, displayName);
    if (ok) sent++;
    else failed++;
    const mid = String((m as { memberId?: unknown }).memberId ?? "");
    if (mid) {
      await logDelivery(db, {
        memberId: mid, dedupeKey: weekKey, channel: "email", status: ok ? "sent" : "failed",
        ...(ok ? {} : { error: "Email provider did not accept the message" }),
        category: "fan-tips", level: "personal", title: "Your weekly hockey tips",
        ...((m as { clubId?: string }).clubId ? { clubId: String((m as { clubId?: string }).clubId) } : {}),
      });
    }
  }

  return NextResponse.json({ ok: true, scanned: rows.length, sent, skipped, failed });
}

export const GET = loggedCron("weekly-fan-tips", GET_handler);
