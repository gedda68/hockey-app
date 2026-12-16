// GET /api/admin/page-speed?days=7 — real visitors' page timings against the speed budget, per page. Super-admin only.
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { BUDGET, METRICS, percentile, verdict, type Metric } from "@/lib/perf/budget";

type Row = { day: string; route: string; metric: Metric; count: number; buckets?: Record<string, number> };

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (session.role !== "super-admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const days = Math.min(30, Math.max(1, Math.floor(Number(request.nextUrl.searchParams.get("days"))) || 7));
  const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const db = (await clientPromise).db(dbName());
  const rows = (await db.collection("web_vitals_daily").find({ day: { $gte: since } }, { projection: { _id: 0 } }).limit(20000).toArray()) as unknown as Row[];

  const merged = new Map<string, { route: string; metric: Metric; count: number; counts: number[] }>();
  for (const r of rows) {
    const k = `${r.route}|${r.metric}`;
    const m = merged.get(k) ?? { route: r.route, metric: r.metric, count: 0, counts: [] };
    m.count += r.count;
    for (const [i, n] of Object.entries(r.buckets ?? {})) m.counts[Number(i)] = (m.counts[Number(i)] ?? 0) + n;
    merged.set(k, m);
  }
  const routes = new Map<string, Record<string, { p75: number | null; verdict: string; samples: number }>>();
  for (const m of merged.values()) {
    const p75 = percentile(m.metric, Array.from({ length: Math.max(m.counts.length, 1) }, (_, i) => m.counts[i] ?? 0));
    const cur = routes.get(m.route) ?? {};
    cur[m.metric] = { p75, verdict: verdict(m.metric, p75), samples: m.count };
    routes.set(m.route, cur);
  }
  const list = [...routes.entries()].map(([route, metrics]) => ({ route, metrics, samples: Math.max(...Object.values(metrics).map((x) => x.samples)) })).sort((a, b) => b.samples - a.samples).slice(0, 100);
  return NextResponse.json({ days, budget: BUDGET, metrics: METRICS, routes: list });
}
