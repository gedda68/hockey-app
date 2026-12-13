// Import a HockeyEd (eTrainU) accreditation report into the credentials register: preview first, map each course to one of
// our levels once, then save. Imported accreditations count as verified, with the course name and the import recorded.

"use client";

import { useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/admin/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { KIND_LABEL, KINDS, type Kind } from "@/lib/credentials/rules";
import type { Outcome, PlannedRow } from "@/lib/credentials/hockeyEdImport";

interface Unmapped { courseKey: string; courseName: string; rows: number; suggestion: { kind?: Kind; levelKey?: string; scheme?: string } }
interface Preview { rows: PlannedRow[]; counts: Record<Outcome, number>; unmapped: Unmapped[]; ladders: Partial<Record<Kind, { key: string; label: string }[]>>; schemes: { key: string; label: string }[]; total: number }
interface Pick { kind: Kind | ""; level: string; ignore: boolean }

const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800";
const btn = "rounded-xl px-4 py-2 text-sm font-black disabled:opacity-50";
const LABEL: Record<Outcome, string> = {
  new: "Will be added", update: "Renewal date will change", unchanged: "Already in the register", unmapped: "Course not mapped yet", ignored: "Ignored course", unmatched: "No matching member",
  ambiguous: "More than one matching member", not_completed: "Not completed", bad_date: "Date couldn't be read", no_date: "No date achieved", no_permission: "You can't import this kind",
};
const GOOD: Outcome[] = ["new", "update"];
const day = (s?: string | null) => (s ? new Date(s + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "No expiry");

export default function HockeyEdImportPage() {
  const { user } = useAuth();
  const [csv, setCsv] = useState("");
  const [assoc, setAssoc] = useState("");
  const [view, setView] = useState<Preview | null>(null);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [filter, setFilter] = useState<Outcome | "all">("all");
  const associationId = assoc || user?.associationId || "";

  async function post(confirm: boolean) {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/admin/credentials/import", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv, associationId, confirm }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg({ ok: false, text: d.error ?? "That didn't work." }); return; }
      if (confirm) { setMsg({ ok: true, text: `Saved: ${d.created} added, ${d.renewed} renewal dates changed.` }); setView(null); setCsv(""); return; }
      setView(d);
      setPicks(Object.fromEntries((d.unmapped as Unmapped[]).map((u) => [u.courseKey, { kind: u.suggestion.kind ?? "", level: u.suggestion.levelKey ?? u.suggestion.scheme ?? "", ignore: false }])));
    } finally { setBusy(false); }
  }

  async function saveMap() {
    if (!view) return;
    setBusy(true); setMsg(null);
    try {
      const maps = view.unmapped.filter((u) => picks[u.courseKey]?.kind).map((u) => { const p = picks[u.courseKey]; return { courseName: u.courseName, kind: p.kind, ignore: p.ignore, ...(p.kind === "safety" ? { scheme: p.level } : { levelKey: p.level }) }; });
      const r = await fetch("/api/admin/credentials/course-map", { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ associationId, maps }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg({ ok: false, text: d.error ?? "Couldn't save the mapping." }); return; }
      setMsg({ ok: true, text: `Saved ${d.saved} course mapping${d.saved === 1 ? "" : "s"}.` });
      await post(false);
    } finally { setBusy(false); }
  }

  const todo = view ? view.counts.new + view.counts.update : 0;
  const shown = view?.rows.filter((r) => filter === "all" || r.outcome === filter) ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <PageHeader eyebrow="Credentials" title="Import HockeyEd accreditations" subtitle="Bring coach, umpire and technical levels, with renewal dates, in from your HockeyEd (eTrainU) accreditation report." />
      <p className="text-sm font-semibold text-slate-600">Export the accreditation report from HockeyEd as a CSV and paste or choose it below. Members are matched by member number or email (or name and date of birth). Accreditations with no expiry date are kept as lasting. Nothing is saved until you confirm. <Link href="/admin/credentials" className="font-black underline">Back to credentials</Link></p>
      {msg && <p role="status" className={`rounded-xl p-3 text-sm font-bold ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}

      <section className="space-y-3 rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
        {user?.role === "super-admin" && <label className="block text-xs font-bold text-slate-600">Association ID<input className={input} value={assoc} onChange={(e) => setAssoc(e.target.value)} /></label>}
        <label className="block text-xs font-bold text-slate-600">Report file (CSV)
          <input type="file" accept=".csv,text/csv" className={input} onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} />
        </label>
        <label className="block text-xs font-bold text-slate-600">Or paste it here
          <textarea className={`${input} font-mono`} rows={5} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder="Member number,First name,Last name,Course,Date achieved,Expiry date" />
        </label>
        <button className={`${btn} bg-[var(--brand-ink,#06054e)] text-white`} disabled={busy || !csv.trim() || !associationId} onClick={() => post(false)}>{busy ? "Reading…" : "Preview"}</button>
      </section>

      {view && (
        <>
          <section className="grid gap-2 sm:grid-cols-4">
            {(Object.keys(view.counts) as Outcome[]).filter((o) => view.counts[o] > 0).map((o) => (
              <button key={o} onClick={() => setFilter(filter === o ? "all" : o)} className={`rounded-2xl border-2 p-3 text-left ${filter === o ? "border-[var(--brand-ink,#06054e)]" : "border-slate-100"} ${GOOD.includes(o) ? "bg-emerald-50" : o === "unchanged" || o === "ignored" ? "bg-slate-50" : "bg-amber-50"}`}>
                <p className="text-2xl font-black text-[var(--brand-ink,#06054e)]">{view.counts[o]}</p>
                <p className="text-xs font-black uppercase text-slate-600">{LABEL[o]}</p>
              </button>
            ))}
          </section>

          {view.unmapped.length > 0 && (
            <section className="space-y-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-5">
              <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Match these courses to your levels</h2>
              <p className="text-sm font-semibold text-slate-700">You only do this once per course; it is remembered for later imports. Suggestions come from the course name, so check them.</p>
              {view.unmapped.map((u) => {
                const p = picks[u.courseKey] ?? { kind: "", level: "", ignore: false };
                const set = (patch: Partial<Pick>) => setPicks((x) => ({ ...x, [u.courseKey]: { ...p, ...patch } }));
                const options = p.kind === "safety" ? view.schemes.map((s) => ({ key: s.key, label: s.label })) : p.kind ? view.ladders[p.kind] ?? [] : [];
                return (
                  <div key={u.courseKey} className="grid gap-2 rounded-xl bg-white p-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center">
                    <p className="text-sm font-black text-slate-800">{u.courseName} <span className="text-xs font-semibold text-slate-500">({u.rows} row{u.rows === 1 ? "" : "s"})</span></p>
                    <select aria-label={`Kind for ${u.courseName}`} className={input} value={p.kind} onChange={(e) => set({ kind: e.target.value as Kind | "", level: "" })}>
                      <option value="">Kind…</option>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                    </select>
                    <select aria-label={`Level for ${u.courseName}`} className={input} value={p.level} disabled={!p.kind || p.ignore} onChange={(e) => set({ level: e.target.value })}>
                      <option value="">Level…</option>{options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </select>
                    <label className="flex items-center gap-1 text-xs font-bold text-slate-600"><input type="checkbox" checked={p.ignore} onChange={(e) => set({ ignore: e.target.checked })} />Ignore</label>
                  </div>
                );
              })}
              <button className={`${btn} bg-[var(--brand-ink,#06054e)] text-white`} disabled={busy || !view.unmapped.some((u) => picks[u.courseKey]?.kind && (picks[u.courseKey].ignore || picks[u.courseKey].level))} onClick={saveMap}>Save mapping and check again</button>
            </section>
          )}

          <section className="overflow-x-auto rounded-2xl border-2 border-slate-100 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-black uppercase text-slate-500"><tr><th className="p-2">Line</th><th className="p-2">Person</th><th className="p-2">Course</th><th className="p-2">Becomes</th><th className="p-2">Achieved</th><th className="p-2">Renew by</th><th className="p-2">Result</th></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.line} className="border-t border-slate-100 align-top">
                    <td className="p-2 font-semibold text-slate-500">{r.line}</td>
                    <td className="p-2 font-bold text-slate-800">{r.person}</td>
                    <td className="p-2 text-slate-700">{r.course}</td>
                    <td className="p-2 text-slate-700">{r.levelLabel ?? r.schemeLabel ?? ""}{r.kind ? <span className="text-xs text-slate-500"> ({r.kind})</span> : null}</td>
                    <td className="p-2 text-slate-700">{r.issuedOn ? day(r.issuedOn) : ""}</td>
                    <td className="p-2 text-slate-700">{r.issuedOn ? day(r.expiresOn) : ""}</td>
                    <td className="p-2 text-xs font-bold text-slate-700">{LABEL[r.outcome]}{r.detail ? <span className="block font-semibold text-slate-500">{r.detail}</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {view.total > view.rows.length && <p className="p-3 text-xs font-semibold text-slate-500">Showing the first {view.rows.length} of {view.total} rows. All rows are saved when you confirm.</p>}
          </section>

          <div className="flex items-center gap-3">
            <button className={`${btn} bg-emerald-700 text-white`} disabled={busy || todo === 0} onClick={() => post(true)}>{todo === 0 ? "Nothing to save" : `Save ${view.counts.new} new and ${view.counts.update} renewal${view.counts.update === 1 ? "" : "s"}`}</button>
            <p className="text-xs font-semibold text-slate-500">Saved as verified, recorded as imported from HockeyEd.</p>
          </div>
        </>
      )}
    </div>
  );
}
