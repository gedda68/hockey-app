"use client";

/** /my-umpiring/report/[fixtureId] — the umpire's report on a match they umpired. */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { INCIDENT_KINDS, INCIDENT_LABEL, PITCH_CONDITIONS, STATE_LABEL, type ReportState } from "@/lib/officiating/matchReport";

type Incident = { kind: (typeof INCIDENT_KINDS)[number]; teamId?: string | null; minute?: number | null; description: string };
type Match = { fixtureId: string; seasonCompetitionId: string; round?: number; scheduledStart?: string | null; venueName?: string | null; umpireType: string; state: ReportState; report?: Partial<{ startedOnTime: boolean | null; lateStartMinutes: number | null; pitch: string | null; scoreAgrees: boolean | null; scoreNote: string | null; incidents: Incident[]; notes: string | null; status: string }> | null };

const field = "w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-sm font-semibold";
const pill = (on: boolean) => `rounded-xl border-2 px-4 py-2 text-sm font-black ${on ? "border-[var(--brand-frame,#06054e)] bg-[var(--brand-frame,#06054e)] text-white" : "border-slate-300 text-slate-700"}`;

export default function MatchReportPage() {
  const { fixtureId } = useParams<{ fixtureId: string }>();
  const [match, setMatch] = useState<Match | null>(null);
  const [teams, setTeams] = useState<{ teamId: string; name: string }[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [startedOnTime, setStartedOnTime] = useState<boolean | null>(null);
  const [late, setLate] = useState("");
  const [pitch, setPitch] = useState<string | null>(null);
  const [scoreAgrees, setScoreAgrees] = useState<boolean | null>(null);
  const [scoreNote, setScoreNote] = useState("");
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    const r = await fetch(`/api/member/match-reports?fixtureId=${encodeURIComponent(fixtureId)}`);
    if (r.status === 401) { setErr("Sign in to write your report."); return; }
    const j = await r.json().catch(() => ({}));
    const m = (j.matches ?? [])[0] as Match | undefined;
    if (!r.ok || !m) { setErr("You weren't appointed to this match."); return; }
    setMatch(m); setTeams(j.teams ?? []);
    const rep = m.report;
    if (rep) {
      setStartedOnTime(rep.startedOnTime ?? null); setLate(rep.lateStartMinutes ? String(rep.lateStartMinutes) : ""); setPitch(rep.pitch ?? null);
      setScoreAgrees(rep.scoreAgrees ?? null); setScoreNote(rep.scoreNote ?? ""); setIncidents(rep.incidents ?? []); setNotes(rep.notes ?? "");
    }
  }, [fixtureId]);
  useEffect(() => { (async () => { await load(); })(); }, [load]);

  async function save(submit: boolean) {
    if (!match) return;
    setBusy(true);
    const r = await fetch("/api/member/match-reports", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fixtureId, seasonCompetitionId: match.seasonCompetitionId, startedOnTime, lateStartMinutes: startedOnTime === false && late ? Number(late) : null, pitch, scoreAgrees, scoreNote: scoreAgrees === false ? scoreNote : null, incidents: incidents.filter((i) => i.description.trim().length >= 3), notes: notes || null, submit }),
    }).catch(() => null);
    setBusy(false);
    const j = (await r?.json().catch(() => ({}))) ?? {};
    if (!r || !r.ok) { toast.error(j.error ?? "Couldn't save the report."); return; }
    toast.success(submit ? "Report handed in. Thank you." : "Draft saved.");
    await load();
  }

  if (err) return <div className="mx-auto max-w-2xl px-4 py-12"><p className="font-bold text-slate-700">{err}</p><Link href="/my-umpiring" className="mt-4 inline-block text-sm font-black underline">Back to my umpiring</Link></div>;
  if (!match) return <p className="p-8 text-center text-slate-500">Loading…</p>;
  const done = match.state === "submitted";
  const when = match.scheduledStart ? new Date(match.scheduledStart).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" }) : "TBC";

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-8">
      <Link href="/my-umpiring" className="text-sm font-black text-slate-600 underline">← My umpiring</Link>
      <div>
        <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">Match report</h1>
        <p className="text-sm font-bold text-slate-600">Round {match.round ?? "—"} · {when} · {match.venueName?.trim() || "Venue TBC"} · you were {match.umpireType}</p>
        <p className="mt-1 text-xs font-black uppercase tracking-wide text-slate-500">{STATE_LABEL[match.state]}</p>
        <p className="mt-2 text-xs font-semibold text-slate-500">Only you and your association&apos;s officiating managers see this. Don&apos;t put children&apos;s details in the notes beyond what&apos;s needed.</p>
      </div>

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-sm font-black">Did the match start on time?</p>
        <div className="flex gap-2"><button className={pill(startedOnTime === true)} onClick={() => setStartedOnTime(true)}>Yes</button><button className={pill(startedOnTime === false)} onClick={() => setStartedOnTime(false)}>No</button></div>
        {startedOnTime === false && <label className="block text-sm font-bold">Minutes late<input inputMode="numeric" value={late} onChange={(e) => setLate(e.target.value.replace(/\D/g, ""))} className={`${field} mt-1 max-w-[8rem]`} /></label>}
      </section>

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-sm font-black">The pitch</p>
        <div className="flex flex-wrap gap-2">{PITCH_CONDITIONS.map((p) => <button key={p} className={pill(pitch === p)} onClick={() => setPitch(p)}>{p[0].toUpperCase() + p.slice(1)}</button>)}</div>
      </section>

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-sm font-black">Does the score on the system match what you saw?</p>
        <div className="flex gap-2"><button className={pill(scoreAgrees === true)} onClick={() => setScoreAgrees(true)}>Yes</button><button className={pill(scoreAgrees === false)} onClick={() => setScoreAgrees(false)}>No</button></div>
        {scoreAgrees === false && <input value={scoreNote} onChange={(e) => setScoreNote(e.target.value)} placeholder="What was the score?" className={field} />}
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between"><p className="text-sm font-black">Incidents</p>
          <button className="text-sm font-black underline" onClick={() => setIncidents((l) => [...l, { kind: "misconduct", description: "" }])}>+ Add one</button></div>
        {incidents.length === 0 && <p className="text-sm font-semibold text-slate-500">Nothing to report. Add one only if something happened.</p>}
        {incidents.map((inc, i) => (
          <div key={i} className="space-y-2 rounded-xl bg-slate-50 p-3">
            <div className="grid grid-cols-2 gap-2">
              <select aria-label="Kind" value={inc.kind} onChange={(e) => setIncidents((l) => l.map((x, n) => n === i ? { ...x, kind: e.target.value as Incident["kind"] } : x))} className={field}>{INCIDENT_KINDS.map((k) => <option key={k} value={k}>{INCIDENT_LABEL[k]}</option>)}</select>
              <select aria-label="Team" value={inc.teamId ?? ""} onChange={(e) => setIncidents((l) => l.map((x, n) => n === i ? { ...x, teamId: e.target.value || null } : x))} className={field}><option value="">Both or neither</option>{teams.map((t) => <option key={t.teamId} value={t.teamId}>{t.name}</option>)}</select>
            </div>
            <textarea aria-label="What happened" value={inc.description} onChange={(e) => setIncidents((l) => l.map((x, n) => n === i ? { ...x, description: e.target.value } : x))} rows={3} maxLength={1000} placeholder="What happened" className={field} />
            <button className="text-xs font-black text-red-700 underline" onClick={() => setIncidents((l) => l.filter((_, n) => n !== i))}>Remove</button>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <label className="block text-sm font-black">Anything else<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} maxLength={2000} className={`${field} mt-1`} /></label>
      </section>

      <div className="flex flex-wrap gap-3">
        <button disabled={busy} onClick={() => void save(true)} className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-black text-white disabled:opacity-40">{done ? "Update my report" : "Hand in the report"}</button>
        {!done && <button disabled={busy} onClick={() => void save(false)} className="rounded-xl border-2 border-slate-300 px-5 py-3 text-sm font-black text-slate-700 disabled:opacity-40">Save a draft</button>}
      </div>
    </div>
  );
}
