"use client";
// Tournament format planner: pick a layout that suits the number of teams, seeded from last year's placings, move any
// team, then apply. Finals after pools are set up by hand on the draw.

import { use, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import type { FormatOption, Placement } from "@/lib/tournaments/formatPlanner";

import BackLink from "@/components/ui/BackLink";
import TournamentNominationsPanel from "@/components/admin/tournaments/TournamentNominationsPanel";
type Tour = { _id: string; tournamentId: string; name?: string; finalPlacings?: Record<string, number> };
const inp = "rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";

export default function FormatPlannerPage({ params }: { params: Promise<{ tournamentId: string }> }) {
  const { tournamentId } = use(params);
  const api = `/api/admin/tournaments/${encodeURIComponent(tournamentId)}/draw/plan`;
  const [tours, setTours] = useState<Tour[]>([]);
  const [prior, setPrior] = useState("");
  const [teamCount, setTeamCount] = useState(0);
  const [options, setOptions] = useState<FormatOption[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [fresh, setFresh] = useState<string[]>([]);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [placings, setPlacings] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);

  async function call(body: Record<string, unknown>) {
    setErr("");
    const res = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(d.error ?? "Something went wrong"); return null; }
    return d;
  }
  async function suggest(p = prior) {
    setBusy(true); setPlacement(null); setMsg("");
    const d = await call({ action: "suggest", priorTournamentId: p || undefined });
    setBusy(false);
    if (d) { setTeamCount(d.teamCount); setOptions(d.options); setNames(d.names); setFresh(d.newEntryIds); }
  }
  useEffect(() => {
    fetch("/api/admin/tournaments").then((r) => r.json()).then((d) => setTours(Array.isArray(d) ? d : [])).catch(() => undefined);
    void (async () => {
      const res = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "suggest" }) });
      const d = await res.json().catch(() => ({}));
      if (res.ok) { setTeamCount(d.teamCount); setOptions(d.options); setNames(d.names); setFresh(d.newEntryIds); }
    })();
  }, [api]);

  async function choose(optionId: string) {
    setBusy(true);
    const d = await call({ action: "preview", optionId, priorTournamentId: prior || undefined });
    setBusy(false);
    if (d) { setPlacement(d.placement); setNames(d.names); setFresh(d.newEntryIds); }
  }
  const poolKeys = placement ? placement.divisions.flatMap((d, di) => d.pools.map((p, pi) => ({ key: `${di}.${pi}`, label: `${placement.divisions.length > 1 ? d.label + " " : ""}${p.label}` }))) : [];
  function move(entryId: string, to: string) {
    if (!placement) return;
    const [di, pi] = to.split(".").map(Number);
    setPlacement({ divisions: placement.divisions.map((d, a) => ({ ...d, pools: d.pools.map((p, b) => ({ ...p, entryIds: [...p.entryIds.filter((x) => x !== entryId), ...(a === di && b === pi ? [entryId] : [])] })) })) });
  }
  async function apply() {
    if (!placement) return;
    setBusy(true);
    const d = await call({ action: "apply", placement, priorTournamentId: prior || undefined });
    setBusy(false);
    if (d) setMsg("Pools and seeds are on the draw. Set up the finals on the draw screen.");
  }
  async function savePlacings() {
    setBusy(true);
    const d = await call({ action: "placings", placings });
    setBusy(false);
    if (d) setMsg(`Recorded ${d.recorded} final placings. Next year's planner can seed from this tournament.`);
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Tournaments" title="Format planner" subtitle="Pick pools or divisions to suit the number of teams. Seeded from last year's placings; move any team before you apply." />
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <BackLink href="/admin/tournaments">Back to tournaments</BackLink>
        <TournamentNominationsPanel tournamentId={tournamentId} />
        {err && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{err}</p>}
        {msg && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">{msg}</p>}

        <div className="space-y-2 rounded-2xl bg-white p-4 shadow">
          <p className="font-black text-slate-900">{teamCount} teams entered</p>
          <label className="block text-xs font-black uppercase text-slate-500">Seed from last year&apos;s placings
            <select className={inp + " mt-1 block w-full"} value={prior} onChange={(e) => { setPrior(e.target.value); void suggest(e.target.value); }}>
              <option value="">No prior tournament (entry order)</option>
              {tours.filter((t) => t.finalPlacings && t._id !== tournamentId && t.tournamentId !== tournamentId).map((t) => <option key={t._id} value={t._id}>{t.name ?? t.tournamentId}</option>)}
            </select>
          </label>
          {fresh.length > 0 && <p className="text-xs font-semibold text-amber-700">New teams (placed last, move them if needed): {fresh.map((e) => names[e]).join(", ")}</p>}
        </div>

        {options.length === 0 && teamCount < 3 && <p className="text-sm font-semibold text-slate-500">Planning needs at least 3 entered teams.</p>}
        {!placement && options.map((o) => (
          <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow">
            <div>
              <p className="font-black text-slate-900">{o.label}</p>
              <p className="text-xs font-semibold text-slate-500">{o.gamesPerTeam.min === o.gamesPerTeam.max ? o.gamesPerTeam.min : `${o.gamesPerTeam.min} to ${o.gamesPerTeam.max}`} pool games a team · {o.totalPoolGames} pool games · {o.poolRounds} rounds</p>
              {o.warnings.map((w) => <p key={w} className="text-xs font-semibold text-amber-700">{w}</p>)}
            </div>
            <button className={btn} disabled={busy} onClick={() => choose(o.id)}>Use this</button>
          </div>
        ))}

        {placement && (
          <div className="space-y-3">
            {placement.divisions.map((d, di) => (
              <div key={d.divisionId} className="space-y-2 rounded-2xl bg-white p-4 shadow">
                <p className="font-black text-slate-900">{d.label}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {d.pools.map((p, pi) => (
                    <div key={p.poolId} className="rounded-xl border border-slate-200 p-3">
                      <p className="text-xs font-black uppercase text-slate-500">{p.label} · {p.entryIds.length} teams</p>
                      {p.entryIds.map((e) => (
                        <div key={e} className="flex items-center justify-between gap-2 py-1 text-sm font-semibold text-slate-800">
                          <span>{names[e] ?? e}{fresh.includes(e) ? " (new)" : ""}</span>
                          <select aria-label={`Move ${names[e] ?? e}`} className={inp + " py-1 text-xs"} value={`${di}.${pi}`} onChange={(ev) => move(e, ev.target.value)}>
                            {poolKeys.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <div className="flex gap-2"><button className={btn} disabled={busy} onClick={apply}>Apply to the draw</button><button className="text-xs font-black uppercase text-slate-600 underline" onClick={() => setPlacement(null)}>Choose another layout</button></div>
            <p className="text-xs font-semibold text-slate-500">Applying replaces this draw&apos;s pools and clears any knockout games already on it.</p>
          </div>
        )}

        <div className="space-y-2 rounded-2xl bg-white p-4 shadow">
          <p className="font-black text-slate-900">Record this tournament&apos;s final placings</p>
          <p className="text-xs font-semibold text-slate-500">Once it has finished, enter each team&apos;s final place (1 = champion). Next year&apos;s tournament can then seed from it.</p>
          {Object.entries(names).map(([e, n]) => (
            <label key={e} className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-800">{n}
              <input aria-label={`Place for ${n}`} type="number" min={1} max={999} className={inp + " w-20"} value={placings[e] ?? ""} onChange={(ev) => setPlacings((p) => ({ ...p, [e]: ev.target.value }))} />
            </label>
          ))}
          <button className={btn} disabled={busy || !Object.values(placings).some(Boolean)} onClick={savePlacings}>Save placings</button>
        </div>
      </div>
    </div>
  );
}
