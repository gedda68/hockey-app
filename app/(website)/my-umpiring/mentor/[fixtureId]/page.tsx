"use client";

/** /my-umpiring/mentor/[fixtureId] — a mentor's report on each umpire of one match. */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { MENTOR_AREAS, type MentorAreaKey } from "@/lib/officiating/mentorReport";

type Areas = Partial<Record<MentorAreaKey, { positive?: string | null; recommended?: string | null }>>;
type U = { umpireId: string; name: string; role: string; status: string; report?: { rating?: number | null; areas?: Areas } | null };
type M = { fixtureId: string; seasonCompetitionId: string; round: number | null; scheduledStart: string | null; venueName: string | null; umpires: U[] };

const field = "w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-sm font-semibold";

export default function MentorReportPage() {
  const { fixtureId } = useParams<{ fixtureId: string }>();
  const [match, setMatch] = useState<M | null>(null);
  const [err, setErr] = useState("");
  const [pick, setPick] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const [areas, setAreas] = useState<Areas>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/member/mentor-reports?fixtureId=${encodeURIComponent(fixtureId)}`);
    const j = await r.json().catch(() => ({}));
    const m = (j.matches ?? [])[0] as M | undefined;
    if (!r.ok || j.isMentor === false || !m) { setErr("You can't write mentor reports for this match."); return; }
    setMatch(m);
  }, [fixtureId]);
  useEffect(() => { (async () => { await load(); })(); }, [load]);

  function choose(u: U) { setPick(u.umpireId); setRating(u.report?.rating ?? null); setAreas(u.report?.areas ?? {}); }
  const set = (k: MentorAreaKey, side: "positive" | "recommended", v: string) => setAreas((a) => ({ ...a, [k]: { ...a[k], [side]: v } }));

  async function save(submit: boolean) {
    if (!match || !pick) return;
    setBusy(true);
    const r = await fetch("/api/member/mentor-reports", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fixtureId, seasonCompetitionId: match.seasonCompetitionId, umpireId: pick, rating, areas, submit }) }).catch(() => null);
    setBusy(false);
    const j = (await r?.json().catch(() => ({}))) ?? {};
    if (!r || !r.ok) { toast.error(j.error ?? "Couldn't save the report."); return; }
    toast.success(submit ? "Report handed in." : "Draft saved.");
    await load();
  }

  if (err) return <div className="mx-auto max-w-2xl px-4 py-12"><p className="font-bold text-slate-700">{err}</p><Link href="/my-umpiring/mentor" className="mt-4 inline-block text-sm font-black underline">Back</Link></div>;
  if (!match) return <p className="p-8 text-center text-slate-500">Loading…</p>;
  const current = match.umpires.find((u) => u.umpireId === pick);

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-8">
      <Link href="/my-umpiring/mentor" className="text-sm font-black text-slate-600 underline">← Mentor reports</Link>
      <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">Mentor report</h1>
      <p className="text-sm font-bold text-slate-600">Round {match.round ?? "—"} · {match.scheduledStart ? new Date(match.scheduledStart).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" }) : "TBC"} · {match.venueName ?? "Venue TBC"}</p>
      <div className="flex flex-wrap gap-2">
        {match.umpires.map((u) => <button key={u.umpireId} onClick={() => choose(u)} className={`rounded-xl border-2 px-4 py-2 text-sm font-black ${pick === u.umpireId ? "border-[var(--brand-frame,#06054e)] bg-[var(--brand-frame,#06054e)] text-white" : "border-slate-300 text-slate-700"}`}>{u.name} · {u.role}{u.status !== "none" ? ` (${u.status === "submitted" ? "handed in" : "draft"})` : ""}</button>)}
      </div>
      {!current ? <p className="font-semibold text-slate-500">Choose the umpire you are reporting on.</p> : (
        <div className="space-y-4">
          <p className="text-xs font-semibold text-slate-500">The umpire sees what you hand in, so keep it specific and constructive.</p>
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-sm font-black">Rating out of 10 (objective)</p>
            <div className="mt-2 flex flex-wrap gap-2">{Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <button key={n} onClick={() => setRating(n)} className={`h-11 w-11 rounded-xl border-2 text-sm font-black ${rating === n ? "border-[var(--brand-frame,#06054e)] bg-[var(--brand-frame,#06054e)] text-white" : "border-slate-300 text-slate-700"}`}>{n}</button>)}</div>
          </section>
          {MENTOR_AREAS.map((a) => (
            <section key={a.key} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-sm font-black">{a.label}</p>
              <label className="block text-xs font-black uppercase tracking-wide text-emerald-700">What went well<textarea rows={2} maxLength={1000} value={areas[a.key]?.positive ?? ""} onChange={(e) => set(a.key, "positive", e.target.value)} className={`${field} mt-1 normal-case tracking-normal`} /></label>
              <label className="block text-xs font-black uppercase tracking-wide text-amber-700">Recommended to work on<textarea rows={2} maxLength={1000} value={areas[a.key]?.recommended ?? ""} onChange={(e) => set(a.key, "recommended", e.target.value)} className={`${field} mt-1 normal-case tracking-normal`} /></label>
            </section>
          ))}
          <div className="flex flex-wrap gap-3">
            <button disabled={busy} onClick={() => void save(true)} className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-black text-white disabled:opacity-40">{current.status === "submitted" ? "Update the report" : "Hand in the report"}</button>
            {current.status !== "submitted" && <button disabled={busy} onClick={() => void save(false)} className="rounded-xl border-2 border-slate-300 px-5 py-3 text-sm font-black text-slate-700 disabled:opacity-40">Save a draft</button>}
          </div>
        </div>
      )}
    </div>
  );
}
