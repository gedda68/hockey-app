// Season setup: a checklist for each open competition, showing what's done, what's next and where to fix it.
"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Check, Circle, Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import type { SetupView } from "@/lib/competitions/setupFacts";

export default function SeasonSetupPage() {
  const { associationId } = useParams<{ associationId: string }>();
  const [rows, setRows] = useState<SetupView[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/admin/associations/${encodeURIComponent(associationId)}/season-setup`, { credentials: "include" })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "Couldn't load the checklist"); setRows(d.competitions); })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load the checklist"));
  }, [associationId]);

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <PageHeader eyebrow="Competition" title="Season setup" subtitle="Everything a competition needs before round 1. Fix the next step and the list updates." />
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
      {!rows && !error && <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>}
      {rows?.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm font-semibold text-slate-500">No open competitions. Create one from <Link className="underline" href={`/admin/associations/${encodeURIComponent(associationId)}/competitions`}>Competitions</Link>.</p>}
      {rows?.map((c) => {
        const pct = Math.round((c.progress.done / Math.max(1, c.progress.total)) * 100);
        return (
          <section key={c.seasonCompetitionId} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">{c.name} <span className="text-slate-400">{c.season}</span></h2>
              <span className={`rounded-full px-3 py-1 text-xs font-black ${c.progress.ready ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{c.progress.ready ? "Ready" : `${c.progress.done} of ${c.progress.total} done`}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Setup progress"><div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
            <ol className="divide-y divide-slate-100">
              {c.steps.map((s) => (
                <li key={s.id} className="flex items-start gap-3 py-3">
                  <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${s.state === "done" ? "bg-emerald-500 text-white" : s.state === "todo" ? "border-2 border-amber-400 text-amber-500" : "border-2 border-slate-300 text-slate-300"}`}>{s.state === "done" ? <Check size={14} aria-label="Done" /> : <Circle size={10} aria-label={s.state === "todo" ? "To do" : "Optional"} />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-black text-slate-900">{s.title}{s.state === "optional" && <span className="ml-2 text-xs font-bold text-slate-400">optional</span>}</p>
                    <p className="text-sm font-semibold text-slate-600">{s.detail}</p>
                  </div>
                  <Link href={s.href} className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-black ${s.id === c.progress.next?.id ? "bg-[var(--brand-ink,#06054e)] text-white" : "border border-slate-300 text-slate-700"}`}>{s.action}</Link>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
