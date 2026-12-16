// POST /api/public/web-vitals  { name: LCP|INP|CLS|FCP|TTFB, value, path }
// One timing from a visitor's browser, filed into a daily histogram per page and measure. Stores counts only:
// no visitor id, no address, no query string. Rate limited, and always answers 204.
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { rateLimitResponse } from "@/lib/rateLimit";
import { bucketOf, EDGES, isMetric, normalisePath } from "@/lib/perf/budget";

export const WEB_VITALS_DAILY = "web_vitals_daily";

export async function POST(request: NextRequest) {
  const limited = rateLimitResponse(request, "web-vitals");
  if (limited) return limited;
  try {
    const b = (await request.json().catch(() => null)) as { name?: unknown; value?: unknown; path?: unknown } | null;
    const value = Number(b?.value);
    const route = normalisePath(b?.path);
    if (!b || !isMetric(b.name) || !Number.isFinite(value) || value < 0 || value > 600_000 || !route) return new NextResponse(null, { status: 204 });
    const day = new Date().toISOString().slice(0, 10);
    const db = (await clientPromise).db(dbName());
    await db.collection(WEB_VITALS_DAILY).updateOne(
      { day, route, metric: b.name },
      { $inc: { count: 1, [`buckets.${bucketOf(b.name, value)}`]: 1 }, $setOnInsert: { edges: EDGES[b.name] } },
      { upsert: true },
    );
  } catch (e) {
    console.error("web vitals:", e);
  }
  return new NextResponse(null, { status: 204 });
}
