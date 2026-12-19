/**
 * GET /api/cron/admin-weekly-digest
 *
 * Weekly admin digest: emails an association's administrators what needs their attention
 * (results to approve, matches without umpires, overdue umpire reports).
 * Opt-in per association: communication_hub_settings.adminDigestEnabled.
 * Deduped per person per week in reminder_log { type: "admin_weekly_digest", associationId, weekKey, email }.
 *
 * Query: ?secret=CRON_SECRET (or Bearer) · ?dryRun=true · ?associationId=bha
 */

import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { sendEmail, APP_URL } from "@/lib/email/client";
import { coordinatorEmails } from "@/lib/officiating/coordinators";
import { buildAdminDigestEmail, digestItems, loadDigestCounts } from "@/lib/admin/adminDigest";
import { loggedCron } from "@/lib/health/cronLog";

function authorized(request: NextRequest): boolean {
  const secret = String(process.env.CRON_SECRET ?? "").trim();
  if (!secret) return false;
  const auth = request.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  return bearer === secret || (request.nextUrl.searchParams.get("secret") ?? "") === secret;
}

/** Monday-based week key (UTC) and label. */
function weekOf(now: Date) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return { weekKey: d.toISOString().slice(0, 10), weekLabel: `Week of ${d.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}` };
}

async function GET_handler(request: NextRequest) {
  if (!String(process.env.CRON_SECRET ?? "").trim()) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const dryRun = request.nextUrl.searchParams.get("dryRun") === "true";
  const only = request.nextUrl.searchParams.get("associationId")?.trim() || null;
  const db = await getDatabase();
  const now = new Date();
  const { weekKey, weekLabel } = weekOf(now);

  const hubs = await db.collection("communication_hub_settings").find({ scopeType: "association", adminDigestEnabled: true, ...(only ? { scopeId: only } : {}) }, { projection: { scopeId: 1 } }).limit(500).toArray();
  const out: { associationId: string; sent: number; skipped: number; failed: number }[] = [];

  for (const hub of hubs) {
    const associationId = String(hub.scopeId ?? "");
    const row = { associationId, sent: 0, skipped: 0, failed: 0 };
    out.push(row);
    const assoc = await db.collection("associations").findOne({ associationId }, { projection: { name: 1, fullName: 1 } });
    if (!assoc) continue;
    const items = digestItems(await loadDigestCounts(db, associationId, now), associationId);
    const mail = buildAdminDigestEmail({ associationName: String(assoc.fullName ?? assoc.name ?? associationId), weekLabel, items, appUrl: APP_URL });

    const emails = await coordinatorEmails(db, associationId);
    const done = new Set((await db.collection("reminder_log").find({ type: "admin_weekly_digest", associationId, weekKey, email: { $in: emails } }, { projection: { email: 1 } }).toArray()).map((l) => String(l.email)));
    for (const email of emails) {
      if (done.has(email)) { row.skipped++; continue; }
      if (dryRun) { row.sent++; continue; }
      const r = await sendEmail({ to: email, subject: mail.subject, html: mail.html, text: mail.text }).catch(() => ({ success: false }));
      if (!r.success) { row.failed++; continue; }
      row.sent++;
      await db.collection("reminder_log").insertOne({ type: "admin_weekly_digest", associationId, weekKey, email, createdAt: now.toISOString() });
    }
  }
  return NextResponse.json({ ok: true, dryRun, weekKey, associations: out });
}

export const GET = loggedCron("admin-weekly-digest", GET_handler);
