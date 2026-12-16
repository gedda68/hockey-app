"use client";

// Page speed: what real visitors experienced (75th percentile) against the budget, page by page.
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { BUDGET, METRIC_LABEL, formatValue, type Metric, type Verdict } from "@/lib/perf/budget";

type Cell = { p75: number | null; verdict: Verdict; samples: number };
type Data = { days: number; metrics: Metric[]; routes: { route: string; samples: number; metrics: Partial<Record<Metric, Cell>> }[] };
const TONE: Record<Verdict, string> = { good: "bg-emerald-100 text-emerald-800", "needs-work": "bg-amber-100 text-amber-800", poor: "bg-red-100 text-red-700", "no-data": "bg-slate-50 text-slate-400" };
const MARK: Record<Verdict, string> = { good: "Good", "needs-work": "Needs work", poor: "Over budget", "no-data": "" };

export default function PageSpeedClient() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void (async () => {
      const r = await fetch(`/api/admin/page-speed?days=${days}`, { credentials: "include", cache: "no-store" }).catch(() => null);
      const d = await r?.json().catch(() => ({}));
      if (r?.ok) { setData(d); setError(""); } else setError(d?.error || "Couldn't load");
    })();
  }, [days]);

  if (error) return <p className="m-6 rounded-2xl bg-white p-6 text-center text-sm font-semibold text-slate-500">{error}</p>;
  if (!data) return <div className="flex justify-center py-12"><Loader2 className="animate-spin text-slate-400" /></div>;

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Page speed</h1>
          <p className="text-sm text-slate-600">How pages felt to real visitors over the last {data.days} days. Each cell is the time that 3 in 4 visitors beat (the 75th percentile). About one visitor in five is sampled, and no one is identified.</p>
        </div>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period" className="rounded-lg border-2 border-slate-200 px-3 py-1.5 text-sm font-bold">
          {[7, 14, 30].map((d) => <option key={d} value={d}>Last {d} days</option>)}
        </select>
      </div>
      <p className="text-xs text-slate-500">Budget: {data.metrics.map((m) => `${METRIC_LABEL[m]} ${formatValue(m, BUDGET[m].good)}`).join(" · ")}.</p>
      {data.routes.length === 0 ? <p className="rounded-2xl bg-white p-6 text-center text-sm font-semibold text-slate-500">No timings yet. They appear once visitors have loaded pages.</p> : (
        <div className="overflow-x-auto rounded-2xl border-2 border-slate-100 bg-white">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-100 text-xs text-slate-500"><th className="p-3">Page</th>{data.metrics.map((m) => <th key={m} className="p-3">{m}</th>)}<th className="p-3">Samples</th></tr></thead>
            <tbody>
              {data.routes.map((r) => (
                <tr key={r.route} className="border-b border-slate-50">
                  <td className="p-3 font-semibold text-slate-800">{r.route}</td>
                  {data.metrics.map((m) => { const c = r.metrics[m]; return <td key={m} className="p-3"><span className={`rounded-md px-2 py-0.5 text-xs font-black ${TONE[c?.verdict ?? "no-data"]}`}>{c ? formatValue(m, c.p75) : "-"}</span>{c && c.verdict !== "good" ? <span className="sr-only"> {MARK[c.verdict]}</span> : null}</td>; })}
                  <td className="p-3 text-slate-500">{r.samples}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
