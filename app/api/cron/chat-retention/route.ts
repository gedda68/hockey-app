// GET /api/cron/chat-retention — deletes chat messages, pictures and resolved report records past their retention period.
// Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=.

import { NextRequest, NextResponse } from "next/server";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { runChatRetention } from "@/lib/chat/retention";
import { loggedCron } from "@/lib/health/cronLog";

async function GET_handler(request: NextRequest) {
  const secret = String(process.env.CRON_SECRET ?? "").trim();
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? new URL(request.url).searchParams.get("secret");
  if (given !== secret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = (await clientPromise).db(dbName());
  const r = await runChatRetention(db);
  const total = r.messages + r.pictures + r.unsentPictures + r.reports;
  if (total > 0) {
    await logPlatformAudit({ userId: "system", category: "deletion", action: "chat.retention.purge", resourceType: "chat", resourceId: "retention", summary: `Deleted ${r.messages} message(s), ${r.pictures + r.unsentPictures} picture(s) and ${r.reports} resolved report(s) past retention` });
  }
  return NextResponse.json({ ok: true, ...r });
}

export const GET = loggedCron("chat-retention", GET_handler);
