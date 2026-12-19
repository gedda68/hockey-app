// GET /api/cron/admin-handover-reminders — reminds outgoing and incoming administrators when the hand-back checklist is overdue.
// Auth: Bearer CRON_SECRET or ?secret=. ?dryRun=true counts without sending.
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { remindOverdueHandovers } from "@/lib/auth/adminHandoverServer";
import { loggedCron } from "@/lib/health/cronLog";

async function GET_handler(request: NextRequest) {
  const secret = String(process.env.CRON_SECRET ?? "").trim();
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  const url = new URL(request.url);
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? url.searchParams.get("secret");
  if (given !== secret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  return NextResponse.json({ ok: true, ...(await remindOverdueHandovers(db, new Date(), url.searchParams.get("dryRun") === "true")) });
}

export const GET = loggedCron("admin-handover-reminders", GET_handler);
