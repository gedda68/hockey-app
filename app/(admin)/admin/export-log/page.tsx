// Export log: who downloaded which report or data file, and when. Last 3, 6 or 12 months, or between two dates, with filters.
// Scope is enforced by the API (platform admins: everything; association admins: their association and clubs; club admins: their club).

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { FORMATS, LEVEL_LABEL, RANGE_LABEL, type ExportEntry, type Level, type Range, type Summary } from "@/lib/audit/exportLog";

interface Resp { range: { key: Range; label: string; from: string | null; to: string | null }; entries: ExportEntry[]; summary: Summary; summaryTruncated: boolean; roles: string[]; levels: { key: string; label: string }[] }

const input = "rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800";
const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const kb = (b?: number) => (b === undefined ? "" : b < 1024 ? `${b} B` : b < 1_048_576 ? `${Math.ceil(b / 1024)} KB` : `${(b / 1_048_576).toFixed(1)} MB`);
const TONE: Record<Level, string> = { public: "bg-slate-100 text-slate-600", counts: "bg-emerald-100 text-emerald-800", organisation: "bg-sky-100 text-sky-800", personal: "bg-amber-100 text-amber-800", sensitive: "bg-red-100 text-red-700" };
const PRESETS: Range[] = ["3m", "6m", "12m", "custom", "all"];

export default function ExportLogPage() {
  const { user } = useAuth();
  const isSuper = user?.role === "super-admin";
  const [range, setRange] = useState<Range>("3m");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [f, setF] = useState({ person: "", report: "", type: "", level: "", role: "", text: "", associationId: "", clubId: "" });
  const [limit, setLimit] = useState(100);
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const query = useMemo(() => {
    const q = new URLSearchParams();
    if (range === "custom") { if (from) q.set("from", from); if (to) q.set("to", to); } else q.set("range", range);
    for (const [k, v] of Object.entries(f)) if (v.trim()) q.set(k, v.trim());
    return q;
  }, [range, from, to, f]);

  const load = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const q = new URLSearchParams(query); q.set("limit", String(limit));
      const r = await fetch(`/api/admin/export-log?${q}`, { credentials: "include" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "Couldn't load the export log."); setData(null); } else setData(d);
    } finally { setBusy(false); }
  }, [query, limit]);
  useEffect(() => { void load(); }, [load]);

  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const maxDay = Math.max(1, ...(data?.summary.byDay.map((d) => d.count) ?? [1]));
  const csvHref = `/api/admin/export-log?${new URLSearchParams({ ...Object.fromEntries(query), download: "csv" })}`;

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <PageHeader eyebrow="Governance" title="Export log" subtitle="Who downloaded which report or data file, when, and how sensitive it was. The files themselves are never kept." />

      <section className="space-y-3 rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Period">
          {PRESETS.map((p) => (
            <button key={p} onClick={() => setRange(p)} aria-pressed={range === p} className={`rounded-xl px-4 py-2 text-sm font-black ${range === p ? "bg-[var(--brand-ink,#06054e)] text-white" : "border-2 border-slate-200 bg-white text-slate-700"}`}>{RANGE_LABEL[p]}</button>
          ))}
        </div>
        {range === "custom" && (
          <div className="flex flex-wrap gap-3">
            <label className="text-xs font-bold text-slate-600">From<input type="date" className={`${input} block`} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="text-xs font-bold text-slate-600">To<input type="date" className={`${input} block`} value={to} onChange={(e) => setTo(e.target.value)} /></label>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-bold text-slate-600">Person<input className={`${input} block w-full`} placeholder="Name or email" value={f.person} onChange={(e) => set("person", e.target.value)} /></label>
          <label className="text-xs font-bold text-slate-600">Report
            <select className={`${input} block w-full`} value={f.report} onChange={(e) => set("report", e.target.value)}>
              <option value="">Any report</option>
              {data?.summary.byReport.map((r) => <option key={r.report} value={r.report}>{r.label}</option>)}
              {f.report && !data?.summary.byReport.some((r) => r.report === f.report) && <option value={f.report}>{f.report}</option>}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-600">File type
            <select className={`${input} block w-full`} value={f.type} onChange={(e) => set("type", e.target.value)}><option value="">Any</option>{FORMATS.map((x) => <option key={x} value={x}>{x.toUpperCase()}</option>)}</select>
          </label>
          <label className="text-xs font-bold text-slate-600">Sensitivity
            <select className={`${input} block w-full`} value={f.level} onChange={(e) => set("level", e.target.value)}><option value="">Any</option>{(Object.keys(LEVEL_LABEL) as Level[]).map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}</select>
          </label>
          <label className="text-xs font-bold text-slate-600">Their role
            <select className={`${input} block w-full`} value={f.role} onChange={(e) => set("role", e.target.value)}><option value="">Any</option>{data?.roles.map((r) => <option key={r} value={r}>{r}</option>)}</select>
          </label>
          <label className="text-xs font-bold text-slate-600">Report or file name contains<input className={`${input} block w-full`} value={f.text} onChange={(e) => set("text", e.target.value)} /></label>
          {isSuper && <label className="text-xs font-bold text-slate-600">Association ID<input className={`${input} block w-full`} value={f.associationId} onChange={(e) => set("associationId", e.target.value)} /></label>}
          {isSuper && <label className="text-xs font-bold text-slate-600">Club ID<input className={`${input} block w-full`} value={f.clubId} onChange={(e) => set("clubId", e.target.value)} /></label>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button className="text-sm font-black underline" onClick={() => { setF({ person: "", report: "", type: "", level: "", role: "", text: "", associationId: "", clubId: "" }); setRange("3m"); setFrom(""); setTo(""); }}>Clear filters</button>
          <a className="inline-flex items-center gap-1 rounded-xl border-2 border-slate-200 px-3 py-2 text-sm font-black text-slate-700" href={csvHref}><Download className="h-4 w-4" />Download this list (CSV)</a>
          <span className="text-xs font-semibold text-slate-500">Downloading the log is recorded too.</span>
        </div>
      </section>

      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
      {busy && !data && <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>}

      {data && (
        <>
          <p className="text-sm font-semibold text-slate-600">{data.range.label}{data.range.from ? `: ${data.range.from} to ${data.range.to ?? "today"}` : ""}{data.summaryTruncated ? ". Showing the most recent 5,000; narrow the dates to see the rest." : ""}</p>
          <section className="grid gap-3 sm:grid-cols-4">
            {[["Downloads", data.summary.total], ["People", data.summary.people], ["With personal details", data.summary.personal], ["Total size", kb(data.summary.bytes) || "0 B"]].map(([k, v]) => (
              <div key={String(k)} className={`rounded-2xl border-2 p-4 ${k === "With personal details" && data.summary.personal > 0 ? "border-amber-300 bg-amber-50" : "border-slate-100 bg-white"}`}>
                <p className="text-xs font-black uppercase text-slate-500">{k}</p><p className="text-2xl font-black text-[var(--brand-ink,#06054e)]">{v}</p>
              </div>
            ))}
          </section>

          {data.summary.byDay.length > 0 && (
            <section className="rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-black uppercase text-slate-500">Downloads per day</h2>
              <div className="mt-2 flex h-24 items-end gap-0.5" role="img" aria-label={`Downloads per day, busiest day ${maxDay}`}>
                {data.summary.byDay.map((d) => <div key={d.day} title={`${d.day}: ${d.count}`} className="min-w-[3px] flex-1 rounded-t bg-[var(--brand-ink,#06054e)]" style={{ height: `${Math.max(4, (d.count / maxDay) * 100)}%` }} />)}
              </div>
            </section>
          )}

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-black uppercase text-slate-500">Most downloaded</h2>
              <ul className="mt-2 grid gap-1 text-sm font-semibold text-slate-700">{data.summary.byReport.slice(0, 10).map((r) => <li key={r.report} className="flex justify-between gap-2"><button className="text-left underline" onClick={() => set("report", r.report)}>{r.label}</button><span>{r.count}</span></li>)}</ul>
            </div>
            <div className="rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-black uppercase text-slate-500">Who downloads most</h2>
              <ul className="mt-2 grid gap-1 text-sm font-semibold text-slate-700">{data.summary.byPerson.slice(0, 10).map((p) => <li key={p.person} className="flex justify-between gap-2"><button className="text-left underline" onClick={() => set("person", p.person.replace(/\s*\(.*$/, ""))}>{p.person}</button><span>{p.count}{p.personal ? ` (${p.personal} personal)` : ""}</span></li>)}</ul>
            </div>
          </section>

          <section className="overflow-x-auto rounded-2xl border-2 border-slate-100 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-black uppercase text-slate-500"><tr><th className="p-2">When</th><th className="p-2">Person</th><th className="p-2">Report</th><th className="p-2">Type</th><th className="p-2">Sensitivity</th><th className="p-2">Rows</th><th className="p-2">Size</th><th className="p-2">Filters used</th></tr></thead>
              <tbody>
                {data.entries.map((e) => (
                  <tr key={e.exportId} className="border-t border-slate-100 align-top">
                    <td className="p-2 whitespace-nowrap text-slate-600">{when(e.at)}</td>
                    <td className="p-2 font-bold text-slate-800">{e.userName || e.userEmail || e.userId}<span className="block text-xs font-semibold text-slate-500">{e.role}{e.userName && e.userEmail ? ` · ${e.userEmail}` : ""}</span></td>
                    <td className="p-2 text-slate-700">{e.reportLabel}{e.filename ? <span className="block text-xs text-slate-500">{e.filename}</span> : null}</td>
                    <td className="p-2 text-xs font-black uppercase text-slate-600">{e.format}</td>
                    <td className="p-2"><span className={`rounded-full px-2 py-0.5 text-xs font-black ${TONE[e.level]}`}>{LEVEL_LABEL[e.level]}</span></td>
                    <td className="p-2 text-slate-600">{e.rows ?? ""}</td>
                    <td className="p-2 text-slate-600">{kb(e.bytes)}</td>
                    <td className="p-2 text-xs text-slate-500">{e.filters && Object.keys(e.filters).length ? Object.entries(e.filters).map(([k, v]) => `${k}=${v}`).join(", ") : ""}</td>
                  </tr>
                ))}
                {data.entries.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-sm font-semibold text-slate-500">No downloads in this period with these filters.</td></tr>}
              </tbody>
            </table>
            {data.summary.total > data.entries.length && <div className="p-3"><button className="text-sm font-black underline" onClick={() => setLimit((l) => Math.min(500, l + 100))} disabled={limit >= 500}>Show more</button><span className="ml-2 text-xs font-semibold text-slate-500">Showing {data.entries.length} of {data.summary.total}. Download the list for all of them.</span></div>}
          </section>
        </>
      )}
    </div>
  );
}
