"use client";
// Public: raise a concern (signed in or anonymously) and check progress of an anonymous report.
import { useState } from "react";
import { CATEGORIES } from "@/lib/integrity/rules";

const inp = "w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const btn = "rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2 text-sm font-black uppercase text-white disabled:opacity-40";

export default function ReportConcern() {
  const [f, setF] = useState({ category: "conduct", summary: "", description: "", incidentDate: "", clubId: "", respondentName: "", anonymous: false });
  const [done, setDone] = useState<{ ref: string; key?: string } | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [chk, setChk] = useState({ ref: "", key: "" }); const [status, setStatus] = useState("");
  const set = (k: string, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));

  async function submit() {
    setBusy(true); setErr("");
    const res = await fetch("/api/public/integrity", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, incidentDate: f.incidentDate || undefined, clubId: f.clubId.trim() || undefined }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(d.error ?? "Could not send"); return; }
    setDone(d);
  }
  async function check() {
    setStatus("");
    const res = await fetch(`/api/public/integrity?ref=${encodeURIComponent(chk.ref)}&key=${encodeURIComponent(chk.key)}`);
    const d = await res.json().catch(() => ({}));
    setStatus(res.ok ? `Status: ${d.status}${d.outcome ? `. Outcome: ${String(d.outcome).replace("_", " ")}` : ""}` : d.error ?? "Not found");
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-10">
      <h1 className="text-3xl font-black text-[var(--brand-ink,#06054e)]">Raise a concern</h1>
      <p className="text-sm font-semibold text-slate-700">Tell us about behaviour, safety or integrity matters. Only the people handling your concern can see it. If anyone is in immediate danger, call 000 first.</p>
      {done ? (
        <div className="space-y-2 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4">
          <p className="font-black text-emerald-900">Received. Reference {done.ref}</p>
          {done.key && <p className="text-sm font-bold text-emerald-900">Your private key: <code>{done.key}</code>. Keep it: it is the only way to check progress and it can&apos;t be recovered.</p>}
        </div>
      ) : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <label className="block text-sm font-bold text-slate-800">What is it about?
            <select className={inp} value={f.category} onChange={(e) => set("category", e.target.value)}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
          <label className="block text-sm font-bold text-slate-800">Short summary<input className={inp} value={f.summary} onChange={(e) => set("summary", e.target.value)} maxLength={200} /></label>
          <label className="block text-sm font-bold text-slate-800">What happened?<textarea className={inp} rows={6} value={f.description} onChange={(e) => set("description", e.target.value)} /></label>
          <label className="block text-sm font-bold text-slate-800">When (optional)<input type="date" className={inp} value={f.incidentDate} onChange={(e) => set("incidentDate", e.target.value)} /></label>
          <label className="block text-sm font-bold text-slate-800">Who is it about? (optional)<input className={inp} value={f.respondentName} onChange={(e) => set("respondentName", e.target.value)} /></label>
          <label className="block text-sm font-bold text-slate-800">Club code, if you aren&apos;t signed in<input className={inp} value={f.clubId} onChange={(e) => set("clubId", e.target.value)} placeholder="e.g. the club's web address name" /></label>
          <label className="flex items-center gap-2 text-sm font-bold text-slate-800"><input type="checkbox" checked={f.anonymous} onChange={(e) => set("anonymous", e.target.checked)} />Send anonymously (we won&apos;t know who you are, and can&apos;t contact you)</label>
          {err && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{err}</p>}
          <button className={btn} disabled={busy}>Send</button>
        </form>
      )}
      <section className="space-y-2 border-t-2 border-slate-200 pt-6">
        <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Check an anonymous report</h2>
        <input aria-label="Reference" className={inp} placeholder="Reference" value={chk.ref} onChange={(e) => setChk({ ...chk, ref: e.target.value })} />
        <input aria-label="Private key" className={inp} placeholder="Private key" value={chk.key} onChange={(e) => setChk({ ...chk, key: e.target.value })} />
        <button className={btn} onClick={() => void check()} disabled={!chk.ref || !chk.key}>Check</button>
        {status && <p className="text-sm font-bold text-slate-800" role="status">{status}</p>}
      </section>
    </main>
  );
}
