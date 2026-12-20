// app/(admin)/admin/suspensions/page.tsx
// Suspensions and tribunal outcomes. Association administrators record and lift them; clubs and selectors see
// that a person is suspended, for what and until when. A suspension blocks nomination, selection, roster
// and umpire appointments while it is in force.

"use client";

import MemberPicker from "@/components/admin/MemberPicker";
import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { ACTIVITIES, IMPOSER_ROLES } from "@/lib/suspensions/rules";

interface Sus {
  suspensionId: string; memberId: string; memberName: string; appliesTo: string[]; from: string; to?: string;
  status: string; inForce: boolean; reason?: string; decisionRef?: string;
  steps?: { action: string; byName?: string; at: string; reason?: string }[];
}

const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide";
const day = (s?: string) => (s ? new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "until lifted");

export default function SuspensionsPage() {
  const { user } = useAuth();
  const canImpose = !!user && (IMPOSER_ROLES as readonly string[]).includes(user.role);
  const [rows, setRows] = useState<Sus[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/suspensions");
    const d = await res.json();
    setLoaded(true);
    if (!res.ok) { setError(d.error ?? "Failed to load"); return; }
    setRows(d.suspensions);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function impose(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const fd = new FormData(e.currentTarget);
    const body = {
      memberId: String(fd.get("memberId") ?? "").trim(), appliesTo: fd.getAll("appliesTo").map(String),
      from: String(fd.get("from") ?? ""), to: String(fd.get("to") ?? "") || undefined,
      reason: String(fd.get("reason") ?? ""), decisionRef: String(fd.get("decisionRef") ?? "") || undefined,
    };
    const res = await fetch("/api/admin/suspensions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json();
    if (!res.ok) { setError(d.error ?? "Failed"); return; }
    (e.target as HTMLFormElement).reset(); load();
  }

  async function lift(id: string) {
    setError("");
    const res = await fetch(`/api/admin/suspensions/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lift", reason: note[id] ?? "" }) });
    const d = await res.json();
    if (!res.ok) { setError(d.error ?? "Failed"); return; }
    setNote((n) => ({ ...n, [id]: "" })); load();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <PageHeader eyebrow="Discipline" title="Suspensions" subtitle="A suspension blocks nomination, selection, rosters and umpire appointments while it is in force." />
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}

      {canImpose && (
        <form onSubmit={impose} className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-5">
          <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">Record a suspension</h2>
          <div className="grid gap-3 md:grid-cols-4">
            <label className="text-xs font-bold text-slate-600">Member<MemberPicker name="memberId" required className={input} /></label>
            <label className="text-xs font-bold text-slate-600">From<input type="date" name="from" required className={input} /></label>
            <label className="text-xs font-bold text-slate-600">To <span className="font-normal">(blank = until lifted)</span><input type="date" name="to" className={input} /></label>
            <label className="text-xs font-bold text-slate-600">Tribunal reference<input name="decisionRef" className={input} /></label>
          </div>
          <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-600">
            Covers: {ACTIVITIES.map((a) => <label key={a} className="flex items-center gap-1"><input type="checkbox" name="appliesTo" value={a} defaultChecked={a === "playing"} /> {a}</label>)}
          </div>
          <label className="block text-xs font-bold text-slate-600">Reason for the decision
            <textarea name="reason" required minLength={10} rows={2} className={input} />
          </label>
          <button className={`${btn} bg-[var(--brand-frame,#06054e)] text-white`}>Record suspension</button>
        </form>
      )}

      <div className="space-y-3">
        {!loaded ? <p role="status" className="text-sm font-semibold text-slate-500">Loading…</p> : rows.length === 0 && <p className="text-sm font-semibold text-slate-500">No suspensions recorded.</p>}
        {rows.map((s) => (
          <div key={s.suspensionId} className="rounded-2xl border-2 border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-black text-slate-800">{s.memberName} · {s.appliesTo.join(", ")}</p>
              <span className={`rounded-full px-3 py-1 text-xs font-black ${s.inForce ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"}`}>{s.inForce ? "In force" : s.status === "lifted" ? "Lifted" : "Not in force"}</span>
            </div>
            <p className="text-xs font-semibold text-slate-500">{day(s.from)} to {day(s.to)}{s.decisionRef ? ` · ${s.decisionRef}` : ""}</p>
            {s.reason && <p className="mt-2 text-sm text-slate-700">{s.reason}</p>}
            {!!s.steps?.length && <ul className="mt-2 space-y-0.5 text-xs text-slate-500">{s.steps.map((st, i) => <li key={i}>{st.action} · {st.byName ?? "—"} · {day(st.at)}{st.reason && i > 0 ? ` · “${st.reason}”` : ""}</li>)}</ul>}
            {canImpose && s.status === "active" && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input className={`${input} max-w-xs`} placeholder="Reason for lifting" value={note[s.suspensionId] ?? ""} onChange={(e) => setNote((n) => ({ ...n, [s.suspensionId]: e.target.value }))} />
                <button onClick={() => lift(s.suspensionId)} className={`${btn} bg-emerald-100 text-emerald-800`}>Lift</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
