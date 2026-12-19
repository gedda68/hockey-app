// GET /api/cron/events-complete — marks scheduled events that have finished as Completed.
// Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=.

import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { completePastEvents } from "@/lib/events/autoComplete";
import { loggedCron } from "@/lib/health/cronLog";

async function GET_handler(request: NextRequest) {
  const secret = String(process.env.CRON_SECRET ?? "").trim();
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? new URL(request.url).searchParams.get("secret");
  if (given !== secret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = (await clientPromise).db(dbName());
  return NextResponse.json({ completed: await completePastEvents(db) });
}

export const GET = loggedCron("events-complete", GET_handler);
