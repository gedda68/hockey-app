// app/(admin)/admin/selection-appeals/page.tsx
// Players (and parents for children) appeal a published squad decision; administrators who had no part in the
// selection decide. Panel members, whoever finalised or ratified the squad, and anyone with a conflict are refused.

"use client";

import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import { GROUNDS, GROUND_LABEL, type Appeal } from "@/lib/selection/appeals";

interface Eligible { nominationId: string; nomineeName?: string; windowTitle: string; closes: string }
interface Win { windowId: string; title: string; status: string }

const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";
const day = (s: string) => new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export default function SelectionAppealsPage() {
  const [feedback, setFeedback] = useState<{ windowTitle: string; text: string; updatedAt: string }[]>([]);
  const [mine, setMine] = useState<Appeal[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [eligible, setEligible] = useState<Eligible[]>([]);
  const [wins, setWins] = useState<Win[]>([]);
  const [windowId, setWindowId] = useState("");
  const [review, setReview] = useState<Appeal[]>([]);
  const [lodging, setLodging] = useState<string | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const loadMine = useCallback(async () => {
    const res = await fetch("/api/admin/selection-appeals?view=mine");
    const d = await res.json().catch(() => ({}));
    if (res.ok) { setMine(d.appeals ?? []); setEligible(d.eligible ?? []); }
    setLoaded(true);
  }, []);
  useEffect(() => {
    let live = true;
    fetch("/api/admin/selection-appeals?view=mine").then((r) => r.json()).then((d) => { if (live) { setMine(d.appeals ?? []); setEligible(d.eligible ?? []); setLoaded(true); } }).catch(() => { if (live) setLoaded(true); });
    fetch("/api/admin/selection-feedback?view=mine").then((r) => r.json()).then((d) => { if (live) setFeedback(d.feedback ?? []); }).catch(() => undefined);
    fetch("/api/admin/nomination-windows?category=rep-team").then((r) => r.json()).then((d) => { if (live) setWins((d.windows ?? []).filter((w: Win) => w.status === "published")); }).catch(() => undefined);
    return () => { live = false; };
  }, []);

  async function loadReview(id: string) {
    setWindowId(id); setReview([]);
    if (!id) return;
    const res = await fetch(`/api/admin/selection-appeals?windowId=${encodeURIComponent(id)}`);
    const d = await res.json().catch(() => ({}));
    if (res.ok) setReview(d.appeals ?? []); else setError(d.error ?? "Could not load");
  }

  async function send(url: string, method: string, body: unknown, done: string) {
    setError(""); setInfo("");
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError(d.error ?? "Could not save"); return false; }
    setInfo(done); loadMine(); if (windowId) loadReview(windowId); return true;
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader title="Selection Appeals" subtitle="Appeal a published squad decision, or decide appeals" />
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
        {info && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">{info}</p>}

        <section className="space-y-3">
          <h2 className="text-lg font-black text-slate-800">Your appeals</h2>
          {!loaded ? <p role="status" className="text-sm font-semibold text-slate-500">Loading…</p> : eligible.length === 0 && mine.length === 0 && <p className="text-sm font-semibold text-slate-500">Nothing to appeal. You can appeal within 14 days of a squad being published if you weren&apos;t selected.</p>}
          {eligible.map((e) => (
            <div key={e.nominationId} className="rounded-2xl bg-white p-4 shadow">
              <p className="font-black text-slate-900">{e.nomineeName ?? "Nomination"} · {e.windowTitle}</p>
              <p className="text-xs font-semibold text-slate-500">You can appeal until {day(e.closes)}.</p>
              {lodging === e.nominationId ? (
                <div className="mt-2 space-y-2">
                  <select className={input} aria-label="Ground for appeal" value={f.ground ?? ""} onChange={(ev) => setF({ ...f, ground: ev.target.value })}>
                    <option value="">Choose a ground…</option>
                    {GROUNDS.map((g) => <option key={g} value={g}>{GROUND_LABEL[g]}</option>)}
                  </select>
                  <textarea className={input} rows={4} aria-label="Your appeal" placeholder="Explain what went wrong and what you would like to happen (at least 50 characters)" value={f.statement ?? ""} onChange={(ev) => setF({ ...f, statement: ev.target.value })} />
                  <button className={btn} onClick={async () => { if (await send("/api/admin/selection-appeals", "POST", { nominationId: e.nominationId, ground: f.ground, statement: f.statement }, "Appeal lodged.")) setLodging(null); }}>Lodge appeal</button>
                </div>
              ) : <button className={btn + " mt-2"} onClick={() => { setLodging(e.nominationId); setF({}); }}>Appeal this decision</button>}
            </div>
          ))}
          {mine.map((a) => (
            <div key={a.appealId} className="rounded-2xl bg-white p-4 shadow">
              <p className="font-black text-slate-900">{a.memberName} <span className="text-xs font-bold uppercase text-slate-500">· {a.status}</span></p>
              <p className="text-xs font-semibold text-slate-500">{GROUND_LABEL[a.ground]} · lodged {day(a.createdAt)}</p>
              {a.decision && <p className="mt-1 text-sm font-semibold text-slate-700">{a.decision.reason}{a.decision.remedy ? ` Next: ${a.decision.remedy}` : ""}</p>}
              {a.status === "lodged" && a.lodgedBy && <button className="mt-2 text-xs font-black uppercase text-red-700" onClick={() => send(`/api/admin/selection-appeals/${a.appealId}`, "PATCH", { action: "withdraw" }, "Appeal withdrawn.")}>Withdraw</button>}
            </div>
          ))}
        </section>

        {feedback.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-black text-slate-800">Feedback from the selection panel</h2>
            {feedback.map((f2, i) => <div key={i} className="rounded-2xl bg-white p-4 shadow"><p className="text-xs font-black uppercase text-slate-500">{f2.windowTitle}</p><p className="mt-1 whitespace-pre-wrap text-sm font-semibold text-slate-700">{f2.text}</p></div>)}
          </section>
        )}

        {wins.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-black text-slate-800">Decide appeals</h2>
            <p className="text-xs font-semibold text-slate-500">Only administrators with no part in the selection can decide. If you were on the panel, finalised or ratified the squad, or have a conflict, you will be refused.</p>
            <select className={input} aria-label="Published window" value={windowId} onChange={(e) => loadReview(e.target.value)}>
              <option value="">Choose a published window…</option>
              {wins.map((w) => <option key={w.windowId} value={w.windowId}>{w.title}</option>)}
            </select>
            {review.map((a) => (
              <div key={a.appealId} className="rounded-2xl bg-white p-4 shadow">
                <p className="font-black text-slate-900">{a.memberName} <span className="text-xs font-bold uppercase text-slate-500">· {a.status}</span></p>
                <p className="text-xs font-semibold text-slate-500">{GROUND_LABEL[a.ground]}</p>
                <p className="mt-1 text-sm font-semibold text-slate-700">{a.statement}</p>
                {a.status === "lodged" && (
                  <div className="mt-2 space-y-2">
                    <textarea className={input} rows={2} aria-label="Reasons" placeholder="Reasons for your decision (at least 30 characters)" value={f[`r${a.appealId}`] ?? ""} onChange={(e) => setF({ ...f, [`r${a.appealId}`]: e.target.value })} />
                    <input className={input} aria-label="What happens next" placeholder="If upheld: what happens next (e.g. the panel reconsiders)" value={f[`m${a.appealId}`] ?? ""} onChange={(e) => setF({ ...f, [`m${a.appealId}`]: e.target.value })} />
                    <div className="flex gap-2">
                      <button className={btn} onClick={() => send(`/api/admin/selection-appeals/${a.appealId}`, "PATCH", { action: "decide", outcome: "upheld", reason: f[`r${a.appealId}`], remedy: f[`m${a.appealId}`] }, "Appeal upheld. The player and the panel chair have been told.")}>Uphold</button>
                      <button className={btn + " !bg-slate-600"} onClick={() => send(`/api/admin/selection-appeals/${a.appealId}`, "PATCH", { action: "decide", outcome: "dismissed", reason: f[`r${a.appealId}`] }, "Appeal dismissed. The player has been told.")}>Dismiss</button>
                    </div>
                  </div>
                )}
                {a.decision && <p className="mt-1 text-xs font-semibold text-slate-500">Decided by {a.decision.byName ?? a.decision.by}: {a.decision.reason}</p>}
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
