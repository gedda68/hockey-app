// app/(admin)/admin/privacy-incidents/page.tsx
// The data breach register. Anyone who runs a club or association can report; association and platform
// administrators assess, notify and close. Clocks: 30 days to assess (Australia), 72 hours to tell a UK/EU authority.

"use client";

import { askText } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import { DATA_TYPES, JURISDICTIONS, JURISDICTION_LABEL, KINDS, KIND_LABEL } from "@/lib/privacy/breach";

interface DL { key: string; label: string; dueAt?: string; note?: string; done: boolean; state: string; hours: number | null }
interface Inc {
  incidentId: string; title: string; description: string; status: string; becameAwareAt: string; kinds: string[]; dataTypes: string[]; jurisdictions: string[];
  affectedCount?: number; containment?: string; deadlines: DL[]; overdue: boolean; suggested: { risk: string; why: string };
  assessment?: { outcome: string; risk: string; reasons: string; byName?: string }; regulator?: { authority: string; at: string }; individuals?: { count: number; method: string };
  steps: { action: string; byName?: string; at: string; note?: string }[];
}

const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide";
const STATE: Record<string, string> = { overdue: "bg-red-100 text-red-700", due_soon: "bg-amber-100 text-amber-800", on_track: "bg-emerald-100 text-emerald-800", done: "bg-slate-100 text-slate-600" };
const when = (s?: string) => (s ? new Date(s).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const label = (s: string) => s.replace(/_/g, " ");

export default function PrivacyIncidentsPage() {
  const [rows, setRows] = useState<Inc[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/privacy-incidents");
    const d = await res.json().catch(() => ({}));
    if (res.ok) { setRows(d.incidents ?? []); setCanManage(!!d.canManage); } else setError(d.error ?? "Couldn't load");
    setLoaded(true);
  }, []);
  useEffect(() => {
    let live = true;
    fetch("/api/admin/privacy-incidents").then((r) => r.json().then((d) => ({ ok: r.ok, d }))).then(({ ok, d }) => {
      if (!live) return;
      if (ok) { setRows(d.incidents ?? []); setCanManage(!!d.canManage); } else setError(d.error ?? "Couldn't load");
      setLoaded(true);
    }).catch(() => { if (live) setLoaded(true); });
    return () => { live = false; };
  }, []);

  async function report(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(""); setInfo("");
    const fd = new FormData(e.currentTarget);
    const body = {
      title: fd.get("title"), description: fd.get("description"), becameAwareAt: fd.get("becameAwareAt") ? new Date(String(fd.get("becameAwareAt"))).toISOString() : "",
      affectedCount: fd.get("affectedCount"), kinds: fd.getAll("kinds"), dataTypes: fd.getAll("dataTypes"), jurisdictions: fd.getAll("jurisdictions"),
    };
    const res = await fetch("/api/admin/privacy-incidents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError(d.error ?? "Couldn't save"); return; }
    setAdding(false); setInfo("Reported. The clocks are running from when you became aware."); load();
  }

  async function act(id: string, action: string, extra: Record<string, unknown> = {}) {
    setError(""); setInfo("");
    const res = await fetch(`/api/admin/privacy-incidents/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError(d.error ?? "Couldn't save"); return; }
    setInfo("Saved."); load();
  }

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader title="Data Breach Register" subtitle="Record a suspected or actual breach and keep to the notification deadlines" />
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <p className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">
          If personal information may have been lost, stolen or shown to the wrong people, report it here straight away. The clocks run from when you first became aware, not from when you report. This register supports your obligations and is not legal advice.
        </p>
        {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
        {info && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">{info}</p>}
        <button className={`${btn} bg-red-600 text-white`} onClick={() => setAdding(!adding)}>{adding ? "Cancel" : "Report a breach"}</button>

        {adding && (
          <form onSubmit={report} className="space-y-3 rounded-2xl bg-white p-4 shadow">
            <input name="title" className={input} placeholder="Short title" required />
            <textarea name="description" className={input} rows={3} placeholder="What happened, what information, who might have seen it" required />
            <label className="block text-xs font-black uppercase text-slate-500">When did you become aware?<input name="becameAwareAt" type="datetime-local" className={input} required /></label>
            <input name="affectedCount" className={input} placeholder="How many people (if known)" inputMode="numeric" />
            <fieldset><legend className="text-xs font-black uppercase text-slate-500">What kind of incident</legend>{KINDS.map((k) => <label key={k} className="mr-4 block text-sm font-semibold"><input type="checkbox" name="kinds" value={k} /> {KIND_LABEL[k]}</label>)}</fieldset>
            <fieldset><legend className="text-xs font-black uppercase text-slate-500">What kinds of information</legend>{DATA_TYPES.map((k) => <label key={k} className="mr-4 inline-block text-sm font-semibold"><input type="checkbox" name="dataTypes" value={k} /> {k}</label>)}</fieldset>
            <fieldset><legend className="text-xs font-black uppercase text-slate-500">Where do the affected people live</legend>{JURISDICTIONS.map((k) => <label key={k} className="mr-4 inline-block text-sm font-semibold"><input type="checkbox" name="jurisdictions" value={k} defaultChecked={k === "AU"} /> {JURISDICTION_LABEL[k]}</label>)}</fieldset>
            <button className={`${btn} bg-[var(--brand-frame,#06054e)] text-white`}>Save report</button>
          </form>
        )}

        {!loaded ? <p role="status" className="text-sm font-semibold text-slate-500">Loading…</p> : rows.length === 0 && <p className="text-sm font-semibold text-slate-500">No incidents recorded.</p>}
        {rows.map((r) => (
          <div key={r.incidentId} className="rounded-2xl bg-white p-4 shadow">
            <button className="flex w-full items-start justify-between text-left" onClick={() => setOpen(open === r.incidentId ? null : r.incidentId)}>
              <div>
                <p className="font-black text-slate-900">{r.title}</p>
                <p className="text-xs font-semibold text-slate-500">Aware {when(r.becameAwareAt)} · {label(r.status)}</p>
              </div>
              {r.overdue && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-black text-red-700">Overdue</span>}
            </button>
            <ul className="mt-2 space-y-1">
              {r.deadlines.map((d) => (
                <li key={d.key} className="flex items-center gap-2 text-xs font-semibold">
                  <span className={`rounded-full px-2 py-0.5 font-black ${STATE[d.state]}`}>{d.state === "done" ? "done" : d.hours === null ? "as soon as practicable" : d.hours < 0 ? `${-d.hours}h overdue` : `${d.hours}h left`}</span>
                  <span>{d.label}</span>
                </li>
              ))}
            </ul>
            {open === r.incidentId && (
              <div className="mt-3 space-y-3 border-t pt-3 text-sm">
                <p className="font-semibold text-slate-700">{r.description}</p>
                <p className="text-xs text-slate-500">Suggested risk: <b>{label(r.suggested.risk)}</b>. {r.suggested.why}</p>
                {r.containment && <p className="text-xs"><b>Contained:</b> {r.containment}</p>}
                {r.assessment && <p className="text-xs"><b>Assessment:</b> {label(r.assessment.outcome)} ({label(r.assessment.risk)}) by {r.assessment.byName}. {r.assessment.reasons}</p>}
                {r.regulator && <p className="text-xs"><b>Regulator told:</b> {r.regulator.authority}, {when(r.regulator.at)}</p>}
                {r.individuals && <p className="text-xs"><b>People told:</b> {r.individuals.count} by {r.individuals.method}</p>}
                {canManage && !["closed", "closed_no_notification"].includes(r.status) && (
                  <div className="space-y-2">
                    <textarea className={input} rows={2} placeholder="Containment, assessment reasons, review or lessons (at least 20 characters)" value={f.text ?? ""} onChange={set("text")} />
                    <div className="flex flex-wrap gap-2">
                      <button className={`${btn} bg-slate-100`} onClick={() => act(r.incidentId, "contain", { note: f.text })}>Record containment</button>
                      {r.status === "reported" && (
                        <>
                          <select className={input + " !w-auto"} value={f.risk ?? ""} onChange={set("risk")}><option value="">Risk to people…</option><option value="none">None</option><option value="risk">Some risk</option><option value="high_risk">High risk</option></select>
                          <label className="text-xs font-bold"><input type="checkbox" onChange={(e) => setF({ ...f, serious: e.target.checked ? "1" : "" })} /> Serious harm likely</label>
                          <button className={`${btn} bg-red-100 text-red-800`} onClick={() => act(r.incidentId, "assess", { outcome: "notify", risk: f.risk, seriousHarmLikely: !!f.serious, reasons: f.text })}>Assess: must report</button>
                          <button className={`${btn} bg-slate-100`} onClick={() => act(r.incidentId, "assess", { outcome: "no_notification", risk: f.risk, seriousHarmLikely: !!f.serious, reasons: f.text })}>Assess: no report needed</button>
                        </>
                      )}
                      {r.status === "awaiting_review" && (
                        <>
                          <button className={`${btn} bg-emerald-100 text-emerald-800`} onClick={() => act(r.incidentId, "review", { decision: "agree", note: f.text })}>Agree: no report</button>
                          <button className={`${btn} bg-red-100 text-red-800`} onClick={() => act(r.incidentId, "review", { decision: "disagree", note: f.text })}>Disagree</button>
                        </>
                      )}
                      {r.status === "assessed_notify" && (
                        <>
                          {!r.regulator && <button className={`${btn} bg-[var(--brand-frame,#06054e)] text-white`} onClick={async () => { const a = (await askText("Which authority was told? (OAIC, ICO…)")); if (a) act(r.incidentId, "record_regulator", { authority: a }); }}>Record regulator told</button>}
                          {!r.individuals && <button className={`${btn} bg-[var(--brand-frame,#06054e)] text-white`} onClick={async () => { const m = (await askText("How were people told? (email, letter…)")); const c = m ? (await askText("How many people?")) : null; if (m && c) act(r.incidentId, "record_individuals", { method: m, count: Number(c) }); }}>Record people told</button>}
                          <button className={`${btn} bg-emerald-100 text-emerald-800`} onClick={() => act(r.incidentId, "close", { lessons: f.text })}>Close with lessons</button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
