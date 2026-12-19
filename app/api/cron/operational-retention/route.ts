// GET /api/cron/operational-retention — clears resolved problem reports older than the retention period.
// Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=. ?dryRun=true only counts.
import { NextRequest, NextResponse } from "next/server";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { runOperationalRetention } from "@/lib/retention/run";
import { loggedCron } from "@/lib/health/cronLog";

async function GET_handler(request: NextRequest) {
  const secret = String(process.env.CRON_SECRET ?? "").trim();
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  const url = new URL(request.url);
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? url.searchParams.get("secret");
  if (given !== secret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const dryRun = url.searchParams.get("dryRun") === "true";

  const db = (await clientPromise).db(dbName());
  const r = await runOperationalRetention(db, new Date(), dryRun);
  if (!dryRun && r.problemReports > 0) {
    await logPlatformAudit({ userId: "system", category: "deletion", action: "retention.problem-reports.purge", resourceType: "problem_reports", resourceId: "retention", summary: `Deleted ${r.problemReports} resolved problem report(s) past retention` });
  }
  return NextResponse.json({ ok: true, ...r });
}

export const GET = loggedCron("operational-retention", GET_handler);
