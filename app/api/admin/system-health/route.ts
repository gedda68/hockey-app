/**
 * GET /api/admin/system-health — is the live site set up properly? Super administrators only.
 * Returns the database check and what is and isn't configured. It says whether each setting is present, never its value.
 */
import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth/middleware";
import { getDatabase } from "@/lib/mongodb";
import { configChecks, worstStatus, type HealthCheck } from "@/lib/health/checks";
import { cronChecks, type CronRunRow } from "@/lib/health/cronJobs";
import { CRON_RUNS } from "@/lib/health/cronLog";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { response } = await requirePermission(request, "system.settings");
  if (response) return response;
  const checks: HealthCheck[] = [];
  const started = Date.now();
  try {
    const db = await getDatabase();
    await db.command({ ping: 1 });
    const ms = Date.now() - started;
    checks.push({ id: "database", group: "Site", label: "Database", status: ms > 1500 ? "warn" : "ok", detail: ms > 1500 ? `Reachable but slow (${ms} ms).` : `Reachable (${ms} ms).` });
  } catch {
    checks.push({ id: "database", group: "Site", label: "Database", status: "fail", detail: "Cannot reach the database.", fix: "Check MONGODB_URI and the database's network access." });
  }
  checks.push(...configChecks(process.env));
  try {
    const rows = (await (await getDatabase()).collection(CRON_RUNS).find({}, { projection: { _id: 0 } }).limit(100).toArray()) as unknown as CronRunRow[];
    checks.push(...cronChecks(rows, new Date(), Boolean(String(process.env.CRON_SECRET ?? "").trim())));
  } catch { /* the database check above already says so */ }
  return NextResponse.json({ checkedAt: new Date().toISOString(), overall: worstStatus(checks), checks });
}
