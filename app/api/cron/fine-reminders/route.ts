// GET /api/cron/fine-reminders — reminds associations about fines they have not paid (14, 28 and 42 days after issue).
// Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=. ?dryRun=true lists what would be sent.
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { sendFineReminders } from "@/lib/finance/fineReminders";
import { loggedCron } from "@/lib/health/cronLog";

async function GET_handler(request: NextRequest) {
  const secret = String(process.env.CRON_SECRET ?? "").trim();
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  const url = new URL(request.url);
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? url.searchParams.get("secret");
  if (given !== secret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  const r = await sendFineReminders(db, new Date(), url.searchParams.get("dryRun") === "true");
  return NextResponse.json({ ok: true, ...r });
}

export const GET = loggedCron("fine-reminders", GET_handler);
