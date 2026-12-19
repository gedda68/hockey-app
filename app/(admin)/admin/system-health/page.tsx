"use client";

// Is the live site set up properly? Shows what is and isn't configured, in plain words, with what to do about it.
// It reports whether a setting is present, never what it is.

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";

interface Check { id: string; group: string; label: string; status: "ok" | "warn" | "fail" | "off"; detail: string; fix?: string }
interface Data { checkedAt: string; overall: "ok" | "warn" | "fail"; checks: Check[] }

const BADGE: Record<Check["status"], { cls: string; text: string }> = {
  ok: { cls: "bg-emerald-100 text-emerald-800", text: "Working" },
  warn: { cls: "bg-amber-100 text-amber-800", text: "Needs attention" },
  fail: { cls: "bg-red-100 text-red-800", text: "Not working" },
  off: { cls: "bg-slate-100 text-slate-600", text: "Not set up" },
};
const OVERALL = { ok: "Everything that is switched on is working.", warn: "Working, with a few things to look at.", fail: "Something important is not working." };

export default function SystemHealthPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/admin/system-health", { credentials: "include", cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't run the checks");
      setData(d);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't run the checks"); } finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const groups = data ? [...new Set(data.checks.map((c) => c.group))] : [];
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-6">
      <PageHeader eyebrow="Platform" title="System health" subtitle="Whether the live site is set up properly. It shows what is set, never the values." />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={load} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border-2 border-slate-200 px-4 py-2 text-sm font-black text-slate-700 disabled:opacity-50"><RefreshCw size={14} className={busy ? "animate-spin" : ""} /> Check again</button>
        {data && <span className="text-xs font-semibold text-slate-500">Checked {new Date(data.checkedAt).toLocaleTimeString("en-AU")}</span>}
      </div>
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
      {!data && !error && <div className="flex justify-center py-12"><Loader2 className="animate-spin text-slate-400" /></div>}
      {data && (
        <>
          <p role="status" className={`rounded-2xl p-4 text-sm font-black ${BADGE[data.overall].cls}`}>{OVERALL[data.overall]}</p>
          {groups.map((g) => (
            <section key={g} aria-label={g} className="space-y-2">
              <h2 className="text-sm font-black uppercase text-slate-500">{g}</h2>
              <ul className="space-y-2">
                {data.checks.filter((c) => c.group === g).map((c) => (
                  <li key={c.id} className="rounded-2xl border-2 border-slate-100 bg-white p-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <p className="min-w-0 flex-1 font-black text-slate-800">{c.label}</p>
                      <span className={`rounded-full px-3 py-1 text-xs font-black ${BADGE[c.status].cls}`}>{BADGE[c.status].text}</span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-600">{c.detail}</p>
                    {c.fix && c.status !== "ok" && <p className="mt-1 text-xs font-bold text-slate-500">To fix: {c.fix}</p>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
