"use client";

// The association's side of the fantasy league: switch tipping on for a season competition and set the points.
// Anyone can join a league that is on, free, and only nicknames are ever shown.

import { use, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";

interface Rules { pointsWinner: number; pointsExactScore: number; lockMinutes: number }
interface Report { reportId: string; league: string; nickname: string; reportedBy: number; reasons: string[]; status: string; hidden: boolean }
interface Squad { enabled: boolean; cap: number }
interface Sponsor { name: string; logoUrl?: string; url?: string }
interface Comp { seasonCompetitionId: string; name: string; league: { enabled: boolean; name: string; rules: Rules; sponsors?: Sponsor[]; squad?: Squad } | null; players: number }

const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";
const labelCls = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-500";
const DEFAULTS: Rules = { pointsWinner: 3, pointsExactScore: 2, lockMinutes: 0 };

export default function FantasyAdminPage({ params }: { params: Promise<{ associationId: string }> }) {
  const { associationId } = use(params);
  const base = `/api/admin/associations/${encodeURIComponent(associationId)}/fantasy`;
  const [comps, setComps] = useState<Comp[] | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<{ id: string; name: string; label: string; rules: Rules; sponsors: Sponsor[]; squad: Squad } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reports, setReports] = useState<Report[]>([]);

  const load = useCallback(async () => {
    try {
      const r = await fetch(base, { credentials: "include" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't load");
      setComps(d.competitions ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't load"); setComps([]); }
  }, [base]);
  const loadReports = useCallback(async () => {
    const r = await fetch(`${base}/reports`, { credentials: "include" }).catch(() => null);
    const d = r && r.ok ? await r.json().catch(() => ({})) : {};
    setReports(Array.isArray(d.reports) ? d.reports : []);
  }, [base]);
  useEffect(() => { void load(); void loadReports(); }, [load, loadReports]);
  const decide = async (reportId: string, action: "hide" | "unhide" | "dismiss") => {
    const r = await fetch(`${base}/reports`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reportId, action }) });
    if (!r.ok) { toast.error("Couldn't save that"); return; }
    toast.success(action === "hide" ? "Hidden from the boards" : action === "unhide" ? "Back on the boards" : "Dismissed");
    await loadReports();
  };

  const save = async (enabled: boolean) => {
    if (!edit) return;
    setBusy(true);
    try {
      const r = await fetch(base, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seasonCompetitionId: edit.id, enabled, name: edit.label, rules: edit.rules, squad: edit.squad, sponsors: edit.sponsors.filter((x) => x.name.trim()) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't save");
      toast.success(enabled ? "The fantasy league is on" : "The fantasy league is off");
      setEdit(null); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save"); } finally { setBusy(false); }
  };
  const setSponsor = (i: number, patch: Partial<Sponsor>) => setEdit((e) => { if (!e) return e; const sp = [...e.sponsors]; sp[i] = { ...(sp[i] ?? { name: "" }), ...patch }; return { ...e, sponsors: sp }; });
  const num = (k: keyof Rules, v: string) => setEdit((e) => (e ? { ...e, rules: { ...e.rules, [k]: Number(v) } } : e));

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <PageHeader eyebrow="Competition" title="Fantasy league" subtitle="Switch on free tipping for a competition. Fans tip the winner of each published game and climb a leaderboard. Only nicknames are ever shown." />
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
      {comps === null ? <div className="flex justify-center py-12"><Loader2 className="animate-spin text-slate-400" /></div> : (
        <>
          {comps.length === 0 ? <p className="rounded-2xl bg-slate-50 p-5 text-sm font-semibold text-slate-600">No season competitions yet. Set one up first.</p> : (
            <ul className="space-y-2">
              {comps.map((c) => (
                <li key={c.seasonCompetitionId} className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-slate-100 bg-white p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-black text-slate-800">{c.name}</p>
                    <p className="text-xs font-semibold text-slate-500">{c.league?.enabled ? `On · ${c.players} fan${c.players === 1 ? "" : "s"} joined · ${c.league.rules.pointsWinner} points for the winner, +${c.league.rules.pointsExactScore} for the exact score` : "Off"}</p>
                  </div>
                  <button type="button" onClick={() => setEdit({ id: c.seasonCompetitionId, name: c.name, label: c.league?.name ?? "", rules: c.league?.rules ?? DEFAULTS, sponsors: c.league?.sponsors ?? [], squad: c.league?.squad ?? { enabled: false, cap: 100 } })} className="rounded-xl border-2 border-slate-200 px-4 py-2 text-sm font-black text-slate-700">{c.league?.enabled ? "Change" : "Switch on"}</button>
                </li>
              ))}
            </ul>
          )}

          {reports.length > 0 && (
            <section aria-label="Reported nicknames" className="space-y-3 rounded-2xl border-2 border-amber-200 bg-white p-5">
              <h2 className="font-black text-slate-800">Reported nicknames</h2>
              <p className="text-xs font-semibold text-slate-500">Fans can report a nickname they see on a leaderboard. Hiding removes the person from your league&apos;s boards only. They keep their account and can still play. Reporters are never shown.</p>
              <ul className="space-y-2">
                {reports.map((r) => (
                  <li key={r.reportId} className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-black text-slate-800">{r.nickname} <span className="text-xs font-semibold text-slate-500">in {r.league}</span></p>
                      <p className="text-xs font-semibold text-slate-500">{r.reportedBy} report{r.reportedBy === 1 ? "" : "s"} · {r.reasons.join(", ")} · {r.hidden ? "hidden" : r.status}</p>
                    </div>
                    {r.hidden ? (
                      <button type="button" onClick={() => decide(r.reportId, "unhide")} className="rounded-xl border-2 border-slate-200 px-3 py-1.5 text-sm font-black text-slate-700">Put back</button>
                    ) : (
                      <>
                        <button type="button" onClick={() => decide(r.reportId, "hide")} className="rounded-xl bg-red-600 px-3 py-1.5 text-sm font-black text-white">Hide from boards</button>
                        {r.status === "open" && <button type="button" onClick={() => decide(r.reportId, "dismiss")} className="rounded-xl border-2 border-slate-200 px-3 py-1.5 text-sm font-black text-slate-700">Dismiss</button>}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {edit && (
            <section aria-label="League settings" className="space-y-4 rounded-2xl border-2 border-teal-200 bg-white p-5">
              <h2 className="font-black text-slate-800">{edit.name}</h2>
              <div><label className={labelCls} htmlFor="fl-name">League name (optional)</label><input id="fl-name" className={inputCls} maxLength={80} placeholder={edit.name} value={edit.label} onChange={(e) => setEdit({ ...edit, label: e.target.value })} /></div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div><label className={labelCls} htmlFor="fl-w">Points for the winner</label><input id="fl-w" type="number" min={0} max={20} className={inputCls} value={edit.rules.pointsWinner} onChange={(e) => num("pointsWinner", e.target.value)} /></div>
                <div><label className={labelCls} htmlFor="fl-x">Bonus for the exact score</label><input id="fl-x" type="number" min={0} max={20} className={inputCls} value={edit.rules.pointsExactScore} onChange={(e) => num("pointsExactScore", e.target.value)} /></div>
                <div><label className={labelCls} htmlFor="fl-l">Tips close (minutes before start)</label><input id="fl-l" type="number" min={0} max={1440} className={inputCls} value={edit.rules.lockMinutes} onChange={(e) => num("lockMinutes", e.target.value)} /></div>
              </div>
              <fieldset className="space-y-2">
                <legend className={labelCls}>Squad game</legend>
                <label className="flex items-center gap-2 text-sm font-bold text-slate-700"><input type="checkbox" className="h-5 w-5" checked={edit.squad.enabled} onChange={(e) => setEdit({ ...edit, squad: { ...edit.squad, enabled: e.target.checked } })} /> Let fans pick a squad of 11 players within a salary cap</label>
                {edit.squad.enabled && (
                  <div className="max-w-xs"><label className={labelCls} htmlFor="fl-cap">Salary cap (50 to 300)</label><input id="fl-cap" type="number" min={50} max={300} className={inputCls} value={edit.squad.cap} onChange={(e) => setEdit({ ...edit, squad: { ...edit.squad, cap: Number(e.target.value) } })} /></div>
                )}
                <p className="text-xs font-semibold text-slate-500">Squads are 1 goalkeeper, 3 defenders, 4 midfielders and 3 strikers. Only adult players who switch it on in their own privacy settings can be picked (a player with no recorded position fills any line), at most 4 from one club in a squad, and protected members never can. Prices start at 7 and move with form.</p>
              </fieldset>
              <fieldset className="space-y-2">
                <legend className={labelCls}>Sponsors shown on this league (up to 3, optional)</legend>
                {[0, 1, 2].map((i) => (
                  <div key={i} className="grid gap-2 sm:grid-cols-3">
                    <input aria-label={`Sponsor ${i + 1} name`} className={inputCls} maxLength={60} placeholder="Sponsor name" value={edit.sponsors[i]?.name ?? ""} onChange={(e) => setSponsor(i, { name: e.target.value })} />
                    <input aria-label={`Sponsor ${i + 1} logo address`} className={inputCls} placeholder="Logo address (https://…)" value={edit.sponsors[i]?.logoUrl ?? ""} onChange={(e) => setSponsor(i, { logoUrl: e.target.value })} />
                    <input aria-label={`Sponsor ${i + 1} website`} className={inputCls} placeholder="Website (https://…)" value={edit.sponsors[i]?.url ?? ""} onChange={(e) => setSponsor(i, { url: e.target.value })} />
                  </div>
                ))}
              </fieldset>
              <p className="text-xs font-semibold text-slate-500">Only published games with two known teams can be tipped. Points are added when a result is approved. The league is free to play; there are no entry fees or cash prizes.</p>
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => save(true)} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-5 py-2.5 text-sm font-black text-white disabled:opacity-50">Save and switch on</button>
                <button type="button" disabled={busy} onClick={() => save(false)} className="rounded-xl border-2 border-slate-200 px-5 py-2.5 text-sm font-black text-slate-700">Save and switch off</button>
                <button type="button" onClick={() => setEdit(null)} className="px-3 text-sm font-black text-slate-500">Cancel</button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
