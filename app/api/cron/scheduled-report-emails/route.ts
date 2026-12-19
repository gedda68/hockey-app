/**
 * GET /api/cron/scheduled-report-emails
 *
 * Sends the reports administrators have scheduled: builds each due report, saves it, makes a private view-only link that
 * expires, and emails the link to the people listed. Weekly goes on Monday and monthly on the 1st (Brisbane); a day the job
 * missed is made up. Each schedule sends once per period. A report that fails is retried the next day.
 *
 * Query: ?secret=CRON_SECRET (or Bearer) · ?dryRun=true
 */
import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { getDatabase } from "@/lib/mongodb";
import { sendEmail, APP_URL } from "@/lib/email/client";
import { buildReport, KIND_LABEL, parseKind, SNAPSHOTS, type ReportParams } from "@/lib/insights/server";
import { MIN_SQUAD_DEFAULT } from "@/lib/insights/league";
import { hashToken, newToken, SHARES } from "@/lib/insights/share";
import { brisbaneDay, isDue, reportEmail, type Frequency } from "@/lib/insights/schedule";
import { loggedCron } from "@/lib/health/cronLog";

function authorized(request: NextRequest): boolean {
  const secret = String(process.env.CRON_SECRET ?? "").trim();
  if (!secret) return false;
  const auth = request.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  return bearer === secret || (request.nextUrl.searchParams.get("secret") ?? "") === secret;
}

type Sched = { scheduleId: string; scopeType: "club" | "association"; scopeId: string; kind: string; frequency: Frequency; recipients: string[]; linkDays: number; createdAt: string; lastRunKey?: string; active?: boolean };

async function GET_handler(request: NextRequest) {
  if (!String(process.env.CRON_SECRET ?? "").trim()) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const dryRun = request.nextUrl.searchParams.get("dryRun") === "true";
  const db = await getDatabase();
  const now = new Date();
  const out = { schedules: 0, due: 0, sent: 0, failed: 0 };

  const rows = (await db.collection("report_schedules").find({ active: { $ne: false } }).limit(2000).toArray()) as unknown as Sched[];
  out.schedules = rows.length;
  const day = brisbaneDay(now);
  const year = Number(day.slice(5, 7)) >= 7 ? Number(day.slice(0, 4)) + 1 : Number(day.slice(0, 4)); // Australian financial year ends in June
  const p: ReportParams = { year, season: String(year), minSquad: MIN_SQUAD_DEFAULT, opening: null, from: `${year - 1}-07-01`, to: `${year}-06-30` };

  for (const s of rows) {
    const { due, key } = isDue(s, now);
    const kind = parseKind(s.kind);
    if (!due || !kind) continue;
    out.due++;
    if (dryRun) continue;
    try {
      const org = s.scopeType === "association"
        ? await db.collection("associations").findOne({ associationId: s.scopeId }, { projection: { name: 1, fullName: 1 } })
        : await db.collection("clubs").findOne({ $or: [{ id: s.scopeId }, { clubId: s.scopeId }] }, { projection: { name: 1 } });
      if (!org) continue;
      const organisation = String((org as { fullName?: string; name?: string }).fullName ?? (org as { name?: string }).name ?? s.scopeId);
      const built = await buildReport(db, { type: s.scopeType, id: s.scopeId }, kind, p);
      const month = day.slice(0, 7);
      const title = `${KIND_LABEL[kind]}: ${day}`;
      const snapshotId = `rpt-${uuidv4()}`;
      await db.collection(SNAPSHOTS).insertOne({ snapshotId, packId: `sched-${s.scheduleId}`, scopeType: s.scopeType, scopeId: s.scopeId, organisation, kind, title, label: day, params: p, data: built.data, sheets: built.sheets, scheduled: true, month, createdAt: now.toISOString(), createdBy: "system" });
      const token = newToken();
      const expiresAt = new Date(now.getTime() + s.linkDays * 86_400_000).toISOString();
      await db.collection(SHARES).insertOne({ shareId: `shr-${uuidv4()}`, tokenHash: hashToken(token), scopeType: s.scopeType, scopeId: s.scopeId, snapshotId, kind, title, createdAt: now.toISOString(), createdBy: "system:scheduled", expiresAt });
      const mail = reportEmail({ title, organisation, link: `${APP_URL.replace(/\/$/, "")}/shared/${token}`, expiresAt, frequency: s.frequency });
      let ok = 0;
      for (const to of s.recipients) {
        const r = await sendEmail({ to, subject: mail.subject, html: mail.html, text: mail.text }).catch(() => ({ success: false }));
        if (r.success) ok++;
      }
      if (ok === 0) { out.failed++; continue; } // nothing went out: try again tomorrow
      out.sent++;
      await db.collection("report_schedules").updateOne({ scheduleId: s.scheduleId }, { $set: { lastRunKey: key, lastSentAt: now.toISOString(), lastRecipientsReached: ok } });
    } catch (e) {
      out.failed++;
      console.error(`scheduled-report-emails ${s.scheduleId}:`, e);
    }
  }
  return NextResponse.json({ ok: true, dryRun, today: day, ...out });
}

export const GET = loggedCron("scheduled-report-emails", GET_handler);
