"use client";
// What the training site would have emailed, texted or pushed. Nothing was really sent.

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";

type Msg = { channel: string; to: string; subject?: string; body: string; link?: string; at: string };

export default function TrainingOutboxPage() {
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/training/outbox");
    const j = await r.json().catch(() => ({}));
    if (r.ok) setMsgs(j.messages ?? []); else setErr(r.status === 404 ? "This only exists on the training site." : j.error ?? "Could not load");
  }, []);
  useEffect(() => { fetch("/api/admin/training/outbox").then(async (r) => { const j = await r.json().catch(() => ({})); if (r.ok) setMsgs(j.messages ?? []); else setErr(r.status === 404 ? "This only exists on the training site." : j.error ?? "Could not load"); }).catch(() => setErr("Could not load")); }, []);
  async function clear() {
    if (!(await askConfirm("Clear everything waiting in the outbox?"))) return; await fetch("/api/admin/training/outbox", { method: "DELETE" }); load(); }

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Training" title="Messages that would have been sent" subtitle="Emails, texts and push messages are kept here instead of being sent." />
      <div className="mx-auto max-w-3xl space-y-3 px-4 py-6">
        {err && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{err}</p>}
        {msgs && <button className="rounded-xl border-2 border-slate-300 px-3 py-1.5 text-xs font-black uppercase text-slate-700" onClick={clear}>Clear</button>}
        {msgs?.length === 0 && <p className="text-sm font-semibold text-slate-600">Nothing yet. Do something that sends a message, such as a nomination or a registration.</p>}
        {msgs?.map((m, i) => (
          <article key={i} className="rounded-2xl border-2 border-slate-200 bg-white p-3">
            <div className="flex flex-wrap gap-2 text-xs font-black uppercase text-slate-500"><span>{m.channel}</span><span>to {m.to}</span><span>{new Date(m.at).toLocaleString("en-AU", { timeZone: "Australia/Brisbane" })}</span></div>
            {m.subject && <h2 className="mt-1 text-sm font-black text-slate-900">{m.subject}</h2>}
            <p className="mt-1 whitespace-pre-wrap text-sm font-semibold text-slate-700">{m.body}</p>
          </article>))}
      </div>
    </div>
  );
}
