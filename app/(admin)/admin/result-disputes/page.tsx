// Result disputes: a club disputes a recorded result within 7 days; competition officials ask questions, correct or dismiss.
"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { statusLabel, isLive, type DisputeStatus } from "@/lib/disputes/rules";
import type { Dispute } from "@/lib/disputes/server";

interface Raisable { seasonCompetitionId: string; fixtureId: string; label: string; score: string; closes: string }
interface View { me: { userId: string; role: string; clubId: string | null }; disputes: Dispute[]; raisable: Raisable[]; windowDays: number }

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" }) : "");
const btn = "rounded-xl px-4 py-2 text-sm font-black disabled:opacity-50";
const tone: Record<DisputeStatus, string> = { open: "bg-amber-100 text-amber-800", info_requested: "bg-sky-100 text-sky-800", upheld: "bg-emerald-100 text-emerald-800", dismissed: "bg-slate-200 text-slate-700", withdrawn: "bg-slate-100 text-slate-500" };

export default function ResultDisputesPage() {
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pick, setPick] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [fix, setFix] = useState<Record<string, { h: string; a: string }>>({});

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/result-disputes", { credentials: "include" });
    setView(r.ok ? await r.json() : { me: { userId: "", role: "", clubId: null }, disputes: [], raisable: [], windowDays: 7 });
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function call(url: string, method: string, body: unknown, done: string) {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      setMsg(r.ok ? { ok: true, text: done } : { ok: false, text: d.error ?? "That didn't work." });
      if (r.ok) { setPick(""); setReason(""); setNotes({}); await load(); }
    } finally { setBusy(false); }
  }
  const act = (id: string, action: string, done: string, extra: Record<string, unknown> = {}) => call(`/api/admin/result-disputes/${id}`, "PATCH", { action, text: notes[id] ?? "", ...extra }, done);

  const club = !!view?.me.clubId;
  const chosen = view?.raisable.find((r) => `${r.seasonCompetitionId}:${r.fixtureId}` === pick);

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <PageHeader eyebrow="Competition" title="Result disputes" subtitle={`If a recorded result is wrong, tell the competition officials within ${view?.windowDays ?? 7} days. The result stays on the ladder, marked “under review”, until they decide.`} />
      {msg && <p role="status" className={`rounded-xl p-3 text-sm font-bold ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}
      {view === null ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div> : (
        <>
          {club && (
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Dispute a result</h2>
              {view.raisable.length === 0 ? <p className="text-sm font-semibold text-slate-500">No recent results to dispute. Results can be disputed for {view.windowDays} days after they are entered.</p> : (
                <>
                  <label className="block text-sm font-bold text-slate-700">Match
                    <select className="mt-1 w-full rounded-xl border-2 border-slate-200 p-3" value={pick} onChange={(e) => setPick(e.target.value)}>
                      <option value="">Choose a match…</option>
                      {view.raisable.map((r) => <option key={r.fixtureId} value={`${r.seasonCompetitionId}:${r.fixtureId}`}>{r.label} ({r.score})</option>)}
                    </select>
                  </label>
                  {chosen && <p className="text-xs font-semibold text-slate-500">You can dispute this until {when(chosen.closes)}.</p>}
                  <label className="block text-sm font-bold text-slate-700">What is wrong?
                    <textarea className="mt-1 w-full rounded-xl border-2 border-slate-200 p-3" rows={4} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: the final score was 3–2, not 2–2. The third goal was scored in the 58th minute." />
                  </label>
                  <button className={`${btn} bg-[var(--brand-ink,#06054e)] text-white`} disabled={busy || !chosen || reason.trim().length < 20}
                    onClick={() => chosen && call("/api/admin/result-disputes", "POST", { seasonCompetitionId: chosen.seasonCompetitionId, fixtureId: chosen.fixtureId, reason }, "Dispute sent to the competition officials.")}>Send dispute</button>
                </>
              )}
            </section>
          )}

          <section className="space-y-3">
            <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">{club ? "Your disputes" : "Disputes"}</h2>
            {view.disputes.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm font-semibold text-slate-500">Nothing here yet.</p>}
            {view.disputes.map((d) => {
              const live = isLive(d.status);
              const fx = fix[d.disputeId] ?? { h: "", a: "" };
              return (
                <article key={d.disputeId} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-black text-slate-900">{d.matchLabel}</h3>
                    <span className={`rounded-full px-3 py-1 text-xs font-black ${tone[d.status]}`}>{statusLabel(d.status)}</span>
                  </div>
                  <p className="text-xs font-semibold text-slate-500">Recorded as {d.resultAtRaise.homeScore ?? "-"} – {d.resultAtRaise.awayScore ?? "-"} · raised {when(d.createdAt)}{d.correctedTo ? ` · corrected to ${d.correctedTo.homeScore} – ${d.correctedTo.awayScore}` : ""}</p>
                  <ol className="space-y-2">
                    {d.thread.map((t, i) => <li key={i} className="rounded-xl bg-slate-50 p-3 text-sm"><span className="font-black text-slate-700">{t.byName ?? "Someone"}</span> <span className="text-xs text-slate-400">{when(t.at)}</span><p className="mt-1 whitespace-pre-wrap font-semibold text-slate-700">{t.text}</p></li>)}
                  </ol>
                  {live && (
                    <div className="space-y-2">
                      <textarea className="w-full rounded-xl border-2 border-slate-200 p-3 text-sm" rows={2} placeholder={club ? "Add a reply or note" : "Note to the club (shown to them)"} value={notes[d.disputeId] ?? ""} onChange={(e) => setNotes({ ...notes, [d.disputeId]: e.target.value })} />
                      {club ? (
                        <div className="flex flex-wrap gap-2">
                          {d.status === "info_requested" && <button className={`${btn} bg-[var(--brand-ink,#06054e)] text-white`} disabled={busy} onClick={() => act(d.disputeId, "reply", "Reply sent.")}>Send reply</button>}
                          <button className={`${btn} border-2 border-slate-300 bg-white text-slate-700`} disabled={busy} onClick={() => act(d.disputeId, "withdraw", "Dispute withdrawn.")}>Withdraw</button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-700">Correct score to
                            <input aria-label="Home score" inputMode="numeric" className="w-16 rounded-lg border-2 border-slate-200 p-2" value={fx.h} onChange={(e) => setFix({ ...fix, [d.disputeId]: { ...fx, h: e.target.value } })} />–
                            <input aria-label="Away score" inputMode="numeric" className="w-16 rounded-lg border-2 border-slate-200 p-2" value={fx.a} onChange={(e) => setFix({ ...fix, [d.disputeId]: { ...fx, a: e.target.value } })} />
                            <span className="text-xs font-semibold text-slate-400">(leave blank if only the note changes)</span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button className={`${btn} bg-emerald-600 text-white`} disabled={busy} onClick={() => act(d.disputeId, "uphold", "Dispute upheld. The ladder has been updated.", fx.h !== "" && fx.a !== "" ? { correctedTo: { homeScore: Number(fx.h), awayScore: Number(fx.a) } } : {})}>Uphold</button>
                            <button className={`${btn} bg-slate-700 text-white`} disabled={busy} onClick={() => act(d.disputeId, "dismiss", "Dispute dismissed. The result stands.")}>Dismiss</button>
                            {d.status === "open" && <button className={`${btn} border-2 border-sky-300 bg-white text-sky-800`} disabled={busy} onClick={() => act(d.disputeId, "request_info", "Question sent to the club.")}>Ask for more information</button>}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
