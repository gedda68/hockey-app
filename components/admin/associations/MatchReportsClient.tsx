"use client";

import { useCallback, useEffect, useState } from "react";
import { INCIDENT_LABEL, STATE_LABEL, type ReportState } from "@/lib/officiating/matchReport";

type Row = {
  fixtureId: string; round: number | null; scheduledStart: string | null; venueName: string | null;
  umpires: { umpireId: string; name: string; role: string; state: ReportState }[];
  reports: { author: string; role: string; startedOnTime: boolean | null; lateStartMinutes: number | null; pitch: string | null; scoreAgrees: boolean | null; scoreNote: string | null; incidents: { kind: keyof typeof INCIDENT_LABEL; description: string; minute?: number | null }[]; notes: string | null }[];
};
type Payload = { summary: { due: number; draft: number; submitted: number; notYet: number }; matches: Row[] };
const tone: Record<ReportState, string> = { due: "bg-amber-100 text-amber-900", draft: "bg-sky-100 text-sky-900", submitted: "bg-emerald-100 text-emerald-900", not_yet: "bg-slate-100 text-slate-600" };

export default function MatchReportsClient({ associationId }: { associationId: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [err, setErr] = useState("");
  const [only, setOnly] = useState<"all" | "due" | "incidents">("all");
  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/associations/${encodeURIComponent(associationId)}/match-reports`, { credentials: "include" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setErr(j.error ?? "Couldn't load the reports."); else setData(j);
  }, [associationId]);
  useEffect(() => { (async () => { await load(); })(); }, [load]);

  if (err) return <p className="text-sm font-bold text-red-700">{err}</p>;
  if (!data) return <p className="text-sm text-slate-500">Loading…</p>;
  const shown = data.matches.filter((m) => only === "all" ? true : only === "due" ? m.umpires.some((u) => u.state === "due") : m.reports.some((r) => r.incidents.length > 0));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([["Still due", data.summary.due, "bg-amber-50"], ["Drafts", data.summary.draft, "bg-sky-50"], ["Handed in", data.summary.submitted, "bg-emerald-50"], ["Not due yet", data.summary.notYet, "bg-slate-50"]] as const).map(([l, n, bg]) => (
          <div key={l} className={`rounded-2xl p-4 ${bg}`}><p className="text-3xl font-black tabular-nums">{n}</p><p className="text-xs font-black uppercase tracking-wide text-slate-600">{l}</p></div>
        ))}
      </div>
      <div className="flex gap-2">
        {([["all", "All matches"], ["due", "Reports still due"], ["incidents", "With incidents"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setOnly(k)} className={`rounded-xl border-2 px-3 py-1.5 text-sm font-black ${only === k ? "border-[var(--brand-frame,#06054e)] bg-[var(--brand-frame,#06054e)] text-white" : "border-slate-300 text-slate-700"}`}>{l}</button>
        ))}
      </div>
      {shown.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center font-bold text-slate-500">Nothing to show.</p>}
      <ul className="space-y-3">
        {shown.map((m) => (
          <li key={m.fixtureId} className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="font-black text-slate-900">Round {m.round ?? "—"} · {m.scheduledStart ? new Date(m.scheduledStart).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" }) : "TBC"} · {m.venueName ?? "Venue TBC"}</p>
            <div className="mt-2 flex flex-wrap gap-2">{m.umpires.map((u) => <span key={u.umpireId} className={`rounded-lg px-2 py-1 text-xs font-black ${tone[u.state]}`}>{u.name} ({u.role}): {STATE_LABEL[u.state]}</span>)}</div>
            {m.reports.map((r, i) => (
              <div key={i} className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                <p className="font-black">{r.author}</p>
                <p>{r.startedOnTime === false ? `Started ${r.lateStartMinutes} min late` : "Started on time"} · Pitch: {r.pitch ?? "—"} · {r.scoreAgrees === false ? `Score differs: ${r.scoreNote}` : "Score agrees"}</p>
                {r.incidents.map((inc, n) => <p key={n} className="mt-1 rounded-lg bg-amber-50 px-2 py-1"><strong>{INCIDENT_LABEL[inc.kind]}:</strong> {inc.description}</p>)}
                {r.notes && <p className="mt-1">{r.notes}</p>}
              </div>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
