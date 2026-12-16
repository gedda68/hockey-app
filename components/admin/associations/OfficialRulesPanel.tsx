"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

interface Rules { minGapMinutes: number; tournamentExclusive: boolean; enforcement: "block" | "warn"; reserveRequiredTournament?: boolean; reserveRequiredFinals?: boolean; travelGapMinutes?: number; maxVenuesPerDay?: number }
const inputCls = "w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm font-semibold";

/** The association's rules for rationing officials' time, plus whether this competition is a tournament. */
export default function OfficialRulesPanel({ associationId, seasonCompetitionId }: { associationId: string; seasonCompetitionId: string }) {
  const a = `/api/admin/associations/${encodeURIComponent(associationId)}/official-rules`;
  const c = `/api/admin/season-competitions/${encodeURIComponent(seasonCompetitionId)}`;
  const [rules, setRules] = useState<Rules | null>(null);
  const [tour, setTour] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void Promise.all([fetch(a, { credentials: "include" }).then((r) => (r.ok ? r.json() : null)), fetch(c, { credentials: "include" }).then((r) => (r.ok ? r.json() : null))]).then(([r, sc]) => {
      if (!live) return;
      if (r?.rules) setRules(r.rules);
      setTour(sc?.isTournament === true);
    });
    return () => { live = false; };
  }, [a, c]);

  async function save() {
    if (!rules) return;
    setBusy(true);
    const [r1, r2] = await Promise.all([
      fetch(a, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rules) }),
      fetch(c, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isTournament: tour }) }),
    ]);
    setBusy(false);
    if (!r1.ok || !r2.ok) { toast.error((await (r1.ok ? r2 : r1).json().catch(() => ({}))).error ?? "Could not save"); return; }
    toast.success("Official rules saved");
  }
  if (!rules) return null;
  return (
    <details className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <summary className="cursor-pointer text-sm font-black text-[var(--brand-ink,#06054e)]">Rules for officials&apos; time</summary>
      <div className="mt-3 grid gap-3 text-sm font-semibold text-slate-700 sm:grid-cols-2">
        <label className="flex items-center gap-2">At least <input aria-label="Minutes between matches" type="number" min={0} max={480} step={15} className={inputCls} value={rules.minGapMinutes} onChange={(e) => setRules({ ...rules, minGapMinutes: Number(e.target.value) })} /> minutes between the start of one match and the next</label>
        <label className="flex items-center gap-2">Add <input aria-label="Travel minutes between venues" type="number" min={0} max={240} step={5} className={inputCls} value={rules.travelGapMinutes ?? 0} onChange={(e) => setRules({ ...rules, travelGapMinutes: Number(e.target.value) })} /> minutes when the next match is at a different venue (0 to switch off)</label>
        <label className="flex items-center gap-2">No more than <input aria-label="Venues per day" type="number" min={0} max={6} className={inputCls} value={rules.maxVenuesPerDay ?? 0} onChange={(e) => setRules({ ...rules, maxVenuesPerDay: Number(e.target.value) })} /> venues in a day (0 for no limit)</label>
        <label className="flex items-center gap-2">When a rule is broken <select aria-label="Enforcement" className={inputCls} value={rules.enforcement} onChange={(e) => setRules({ ...rules, enforcement: e.target.value as Rules["enforcement"] })}><option value="block">Block (override with a reason)</option><option value="warn">Warn only</option></select></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={rules.tournamentExclusive} onChange={(e) => setRules({ ...rules, tournamentExclusive: e.target.checked })} /> Someone working a tournament that day works only that tournament</label>
        <p className="text-xs font-semibold text-slate-500 sm:col-span-2">Every match has two umpires. A third, the reserve umpire, is optional unless you make it required below.</p>
        <label className="flex items-center gap-2"><input type="checkbox" checked={rules.reserveRequiredTournament === true} onChange={(e) => setRules({ ...rules, reserveRequiredTournament: e.target.checked })} /> A reserve umpire is required at tournaments</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={rules.reserveRequiredFinals === true} onChange={(e) => setRules({ ...rules, reserveRequiredFinals: e.target.checked })} /> A reserve umpire is required for finals</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={tour} onChange={(e) => setTour(e.target.checked)} /> This competition is a tournament</label>
        <div className="sm:col-span-2"><button type="button" disabled={busy} onClick={() => void save()} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2 text-sm font-black text-white disabled:opacity-50">Save rules</button></div>
      </div>
    </details>
  );
}
