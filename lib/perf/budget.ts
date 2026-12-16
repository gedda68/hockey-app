// lib/perf/budget.ts
// The page-speed budget and how real visitors' timings are summarised against it. Pure.
// Timings arrive one at a time from the browser, are filed into a small histogram per day, route and measure, and the
// 75th percentile (what Google uses) is read back from the histogram. Nothing identifies a visitor.

export const METRICS = ["LCP", "INP", "CLS", "FCP", "TTFB"] as const;
export type Metric = (typeof METRICS)[number];

/** Good / needs work limits: at or under `good` passes, over `poor` fails (Google's published thresholds). */
export const BUDGET: Record<Metric, { good: number; poor: number; unit: "ms" | "" }> = {
  LCP: { good: 2500, poor: 4000, unit: "ms" },
  INP: { good: 200, poor: 500, unit: "ms" },
  CLS: { good: 0.1, poor: 0.25, unit: "" },
  FCP: { good: 1800, poor: 3000, unit: "ms" },
  TTFB: { good: 800, poor: 1800, unit: "ms" },
};
export const METRIC_LABEL: Record<Metric, string> = { LCP: "Main content shows", INP: "Responds to taps", CLS: "Layout stays put", FCP: "First paint", TTFB: "Server response" };

/** Upper edges of the histogram buckets for each measure. The last bucket is "everything above". */
export const EDGES: Record<Metric, number[]> = {
  LCP: [500, 1000, 1500, 2000, 2500, 3000, 4000, 6000, 10000],
  INP: [50, 100, 150, 200, 300, 500, 1000, 2000],
  CLS: [0.01, 0.025, 0.05, 0.1, 0.15, 0.25, 0.5, 1],
  FCP: [500, 1000, 1500, 1800, 2400, 3000, 4000, 6000],
  TTFB: [200, 400, 600, 800, 1200, 1800, 3000, 5000],
};

export const isMetric = (n: unknown): n is Metric => (METRICS as readonly string[]).includes(String(n));

/** Which bucket a value falls in (0-based). */
export function bucketOf(metric: Metric, value: number): number {
  const edges = EDGES[metric];
  const i = edges.findIndex((e) => value <= e);
  return i === -1 ? edges.length : i;
}

/** The page as a route pattern: no host, no query, and ids/long tokens collapsed so one page isn't a thousand rows. */
export function normalisePath(raw: unknown): string {
  let p = String(raw ?? "");
  try { p = p.startsWith("/") ? p : new URL(p).pathname; } catch { return ""; }
  p = p.split("?")[0].split("#")[0];
  if (!p.startsWith("/")) return "";
  const parts = p.split("/").slice(0, 6).map((s) => (/^\d+$/.test(s) || /^[0-9a-f]{8,}(-[0-9a-f]{4,})*$/i.test(s) || /^[A-Za-z0-9_-]{20,}$/.test(s) || /\d/.test(s) && s.length > 12 ? ":id" : s.slice(0, 40)));
  return parts.join("/").replace(/\/+$/, "") || "/";
}

/** The value at or below which `pct` of visitors fall, read from histogram counts (its bucket's upper edge). */
export function percentile(metric: Metric, counts: number[], pct = 0.75): number | null {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return null;
  const need = total * pct;
  let run = 0;
  for (let i = 0; i < counts.length; i++) {
    run += counts[i] ?? 0;
    if (run >= need) return EDGES[metric][i] ?? EDGES[metric][EDGES[metric].length - 1] * 2;
  }
  return null;
}

export type Verdict = "good" | "needs-work" | "poor" | "no-data";
export function verdict(metric: Metric, p75: number | null): Verdict {
  if (p75 === null) return "no-data";
  const b = BUDGET[metric];
  return p75 <= b.good ? "good" : p75 <= b.poor ? "needs-work" : "poor";
}

export const formatValue = (metric: Metric, v: number | null) => (v === null ? "-" : metric === "CLS" ? v.toFixed(2) : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
