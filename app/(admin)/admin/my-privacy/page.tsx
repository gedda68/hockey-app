// app/(admin)/admin/my-privacy/page.tsx
// Your information: download a copy, ask for a correction, stop marketing, pause use, or ask for deletion.

"use client";

import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import ChildConsentPanel from "@/components/privacy/ChildConsentPanel";
import SearchListingPanel from "@/components/privacy/SearchListingPanel";
import FantasyPlayerPanel from "@/components/privacy/FantasyPlayerPanel";
import PhotoVisibilityPanel from "@/components/privacy/PhotoVisibilityPanel";
import ProtectionPanel from "@/components/privacy/ProtectionPanel";
import { TYPE_HELP, TYPE_LABEL, type RequestType } from "@/lib/privacy/rules";

interface Row { requestId: string; type: RequestType; status: string; receivedAt: string; dueAt: string; completedAt?: string; liftedAt?: string; refusal?: { ground: string; reason: string }; details?: string }

const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-4 py-2 text-xs font-black uppercase tracking-wide";
const day = (s?: string) => (s ? new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "");
const STATUS: Record<string, string> = { received: "Received", in_progress: "Being handled", awaiting_approval: "Waiting for approval", completed: "Done", refused: "Not fully met", withdrawn: "Withdrawn" };

export default function MyPrivacyPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [details, setDetails] = useState<Partial<Record<RequestType, string>>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/member/privacy");
    const d = await res.json().catch(() => ({}));
    if (res.ok) setRows(d.requests ?? []);
    setLoaded(true);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function submit(type: RequestType) {
    setBusy(true); setMsg(null);
    const res = await fetch("/api/member/privacy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, details: details[type] ?? "" }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setMsg({ ok: false, text: d.error ?? "Could not send" }); return; }
    setMsg({ ok: true, text: type === "objection" ? "Done. Marketing and optional messages are switched off." : "Sent. We will reply within 30 days, and you'll see updates here." });
    setDetails((x) => ({ ...x, [type]: "" }));
    load();
  }

  async function lift(id: string) {
    const res = await fetch(`/api/member/privacy/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lift_restriction" }) });
    const d = await res.json().catch(() => ({}));
    if (res.ok) { setMsg({ ok: true, text: "Your information can be used normally again." }); load(); } else setMsg({ ok: false, text: d.error ?? "Could not lift" });
  }

  async function withdraw(id: string) {
    const res = await fetch(`/api/member/privacy/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "withdraw" }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) setMsg({ ok: false, text: d.error ?? "Could not withdraw" });
    load();
  }

  const asks: RequestType[] = ["correction", "objection", "restriction", "erasure"];
  const needsText: RequestType[] = ["correction", "restriction"];
  const open = (s: string) => ["received", "in_progress", "awaiting_approval"].includes(s);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <PageHeader eyebrow="Your information" title="My privacy" subtitle="See what we hold about you, and ask us to change it, stop using it or delete it." />
      {msg && <p role="status" className={`rounded-xl px-4 py-3 text-sm font-bold ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}

      <section className="rounded-2xl border-2 border-slate-200 bg-white p-5">
        <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">{TYPE_LABEL.access}</h2>
        <p className="mt-1 text-sm text-slate-600">{TYPE_HELP.access} It is free and ready straight away. Opinions that selectors or administrators wrote about you, and safety reports, are checked by a person first; if something is held back, the file says so.</p>
        <button onClick={() => window.location.assign("/api/member/privacy/export")} className={`${btn} mt-3 bg-[var(--brand-frame,#06054e)] text-white`}>Download my information</button>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        {asks.map((t) => (
          <div key={t} className="rounded-2xl border-2 border-slate-200 bg-white p-5">
            <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">{TYPE_LABEL[t]}</h2>
            <p className="mt-1 text-sm text-slate-600">{TYPE_HELP[t]}</p>
            {needsText.includes(t) && <textarea className={`${input} mt-3`} rows={3} placeholder={t === "correction" ? "What is wrong, and what it should say" : "Why you want use of your information paused"} value={details[t] ?? ""} onChange={(e) => setDetails((x) => ({ ...x, [t]: e.target.value }))} />}
            <button disabled={busy || rows.some((r) => r.type === t && open(r.status))} onClick={() => submit(t)} className={`${btn} mt-3 ${t === "erasure" ? "bg-red-100 text-red-800" : "bg-slate-100 text-slate-800"} disabled:opacity-40`}>
              {rows.some((r) => r.type === t && open(r.status)) ? "Already requested" : t === "objection" ? "Stop marketing now" : "Send request"}
            </button>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">Your requests</h2>
        {!loaded ? <p role="status" className="text-sm font-semibold text-slate-500">Loading…</p> : rows.length === 0 && <p className="text-sm font-semibold text-slate-500">You haven&apos;t made any requests.</p>}
        {rows.map((r) => (
          <div key={r.requestId} className="rounded-2xl border-2 border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-black text-slate-800">{TYPE_LABEL[r.type]}</p>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-700">{STATUS[r.status] ?? r.status}</span>
            </div>
            <p className="text-xs font-semibold text-slate-500">Received {day(r.receivedAt)}{open(r.status) ? ` · we will reply by ${day(r.dueAt)}` : r.completedAt ? ` · closed ${day(r.completedAt)}` : ""}</p>
            {r.refusal && <p className="mt-2 text-sm text-slate-700">{r.refusal.reason} If you are not satisfied you can complain to us, or to the Office of the Australian Information Commissioner (oaic.gov.au), or your local data protection authority.</p>}
            {r.type === "restriction" && r.status === "completed" && !r.liftedAt && <button onClick={() => lift(r.requestId)} className={`${btn} mt-2 bg-emerald-100 text-emerald-800`}>Lift this pause</button>}
            {open(r.status) && <button onClick={() => withdraw(r.requestId)} className={`${btn} mt-2 bg-slate-100 text-slate-700`}>Withdraw</button>}
          </div>
        ))}
      </section>

      <SearchListingPanel />
      <FantasyPlayerPanel />
      <PhotoVisibilityPanel />
      <ProtectionPanel />
      <ChildConsentPanel />

      <p className="text-xs text-slate-500">Read how we handle personal information on the <a className="underline" href="/privacy">privacy page</a>.</p>
    </div>
  );
}
