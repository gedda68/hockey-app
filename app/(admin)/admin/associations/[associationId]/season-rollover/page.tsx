"use client";
// Season rollover: preview what next season would look like (competitions, teams, fees), then apply it. Member
// renewals use the existing renewal step, shown here as a second part.

import { askConfirm } from "@/lib/ui/dialogs";
import { use, useEffect, useMemo, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import { readPromotionRelegation, rolloverOptionFor } from "@/lib/competitions/promotionRelegation";

type Comp = { seasonCompetitionId: string; competitionName?: string; displayName?: string; season?: string; promotionRelegation?: unknown };
type Opt = { mode: "same" | "tiers"; promote: number; relegate: number; stay?: string[] };
interface Plan { fromSeasonCompetitionId: string; toSeasonCompetitionId: string; name: string; exists: boolean; created?: boolean; warnings: string[]; entryDivisionId: string | null; teams: { teamId: string; name: string; outcome: string; toDivisionId: string | null }[] }
interface Fee { kind: string; id: string; name: string; add: { role: string; amountCents: number }[]; skipped: number }
interface Summary { fromSeason: string; toSeason: string; applied: boolean; competitions: Plan[]; fees: Fee[] }
interface Renewal { fromSeasonYear: string; toSeasonYear: string; dryRun: boolean; deactivatedAssignments: number; createdRoleRequests: number; skippedExistingRoleRequests: number; errors: unknown[] }

interface AgeRow { memberId: string; name: string; fromTeam: string; move: { kind: string; fromGroup: string; toGroup: string | null; age: number | null }; toTeam: string | null }
interface AgeMoves { toSeason: string; applied: boolean; placed: number; alreadyThere: number; notReady: string | null; counts: { stays: number; moves: number; agesOut: number; tooYoung: number; noDate: number; noTeam: number }; players: AgeRow[] }

const inp = "rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

export default function SeasonRolloverPage({ params }: { params: Promise<{ associationId: string }> }) {
  const { associationId } = use(params);
  const [comps, setComps] = useState<Comp[]>([]);
  const [from, setFrom] = useState("");
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [opts, setOpts] = useState<Record<string, Opt>>({});
  const [pct, setPct] = useState("0");
  const [fees, setFees] = useState(true);
  const [sum, setSum] = useState<Summary | null>(null);
  const [ren, setRen] = useState<Renewal | null>(null);
  const [age, setAge] = useState<AgeMoves | null>(null);
  const [msg, setMsg] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/admin/associations/${associationId}/season-competitions`).then((r) => r.json()).then((d) => {
      const list: Comp[] = d.seasonCompetitions ?? [];
      setComps(list);
      const latest = list.map((c) => c.season ?? "").filter((s) => /^\d{4}$/.test(s)).sort().pop();
      if (latest) setFrom(latest);
    }).catch(() => undefined);
  }, [associationId]);

  const seasons = useMemo(() => [...new Set(comps.map((c) => c.season).filter(Boolean) as string[])].sort().reverse(), [comps]);
  const mine = comps.filter((c) => c.season === from);
  const optOf = (id: string): Opt => {
    if (opts[id]) return opts[id];
    const own = readPromotionRelegation(comps.find((c) => c.seasonCompetitionId === id)?.promotionRelegation);
    return rolloverOptionFor(own);
  };
  const setOpt = (id: string, p: Partial<Opt>) => setOpts((o) => ({ ...o, [id]: { ...optOf(id), ...p } }));
  const label = (c: Comp) => c.displayName || `${c.competitionName ?? c.seasonCompetitionId} ${c.season ?? ""}`.trim();

  async function run(apply: boolean, withOpts?: Record<string, Opt>) {
    setBusy(true); setErr(""); setMsg("");
    const ids = mine.filter((c) => picked[c.seasonCompetitionId] !== false).map((c) => c.seasonCompetitionId);
    const res = await fetch(`/api/admin/associations/${associationId}/season-rollover/competitions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fromSeason: from, apply, feePercent: Number(pct) || 0, includeFees: fees, seasonCompetitionIds: ids, options: Object.fromEntries(mine.map((c) => [c.seasonCompetitionId, (withOpts ?? opts)[c.seasonCompetitionId] ?? optOf(c.seasonCompetitionId)])) }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(d.error ?? "Something went wrong"); return; }
    setSum(d); if (apply) setMsg("Created. Review the new draft competitions before publishing anything.");
  }
  async function renew(dryRun: boolean) {
    setBusy(true); setErr("");
    const res = await fetch(`/api/admin/associations/${associationId}/season-rollover`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dryRun, fromSeasonYear: from, toSeasonYear: String(Number(from) + 1) }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(d.error ?? "Something went wrong"); return; }
    setRen(d);
  }

  const ageRun = async (apply: boolean) => {
    setBusy(true); setErr("");
    const r = await fetch(`/api/admin/associations/${associationId}/season-rollover/age-moves`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fromSeason: from, apply }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setBusy(false);
    if (r?.ok) setAge(d); else setErr(d?.error || "Couldn't work out age moves");
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Competitions" title="Season rollover" subtitle="Set up next season from this one. Preview first; nothing is created until you apply, and new competitions start as drafts." />
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        {err && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{err}</p>}
        {msg && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">{msg}</p>}

        <div className="space-y-3 rounded-2xl bg-white p-4 shadow">
          <p className="font-black text-slate-900">1. Competitions, teams and fees</p>
          <label className="block text-xs font-black uppercase text-slate-500">Roll over from
            <select className={inp + " mt-1 block"} value={from} onChange={(e) => { setFrom(e.target.value); setSum(null); setRen(null); }}>
              {seasons.map((s) => <option key={s} value={s}>{s} to {Number(s) + 1}</option>)}
            </select>
          </label>
          {mine.map((c) => (
            <div key={c.seasonCompetitionId} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-3">
              <label className="flex items-center gap-2 text-sm font-bold text-slate-800"><input type="checkbox" checked={picked[c.seasonCompetitionId] !== false} onChange={(e) => setPicked((p) => ({ ...p, [c.seasonCompetitionId]: e.target.checked }))} />{label(c)}</label>
              <select aria-label={`Divisions for ${label(c)}`} className={inp} value={optOf(c.seasonCompetitionId).mode} onChange={(e) => setOpt(c.seasonCompetitionId, { mode: e.target.value as Opt["mode"] })}>
                <option value="same">Same divisions</option>
                <option value="tiers">Promotion and relegation</option>
              </select>
              {optOf(c.seasonCompetitionId).mode === "tiers" && (
                <span className="flex items-center gap-2 text-xs font-bold text-slate-600">
                  Up <input aria-label="Teams promoted" type="number" min={0} max={20} className={inp + " w-16"} value={optOf(c.seasonCompetitionId).promote} onChange={(e) => setOpt(c.seasonCompetitionId, { promote: Number(e.target.value) })} />
                  Down <input aria-label="Teams relegated" type="number" min={0} max={20} className={inp + " w-16"} value={optOf(c.seasonCompetitionId).relegate} onChange={(e) => setOpt(c.seasonCompetitionId, { relegate: Number(e.target.value) })} />
                </span>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm font-bold text-slate-700"><input type="checkbox" checked={fees} onChange={(e) => setFees(e.target.checked)} />Carry fees forward, raised by</label>
            <input aria-label="Fee increase percent" type="number" step="0.1" className={inp + " w-24"} value={pct} onChange={(e) => setPct(e.target.value)} disabled={!fees} /> <span className="text-sm font-bold text-slate-700">%</span>
          </div>
          <button className={btn} disabled={busy || !from} onClick={() => run(false)}>Preview</button>
        </div>

        {sum && (
          <div className="space-y-3 rounded-2xl bg-white p-4 shadow">
            <p className="font-black text-slate-900">{sum.applied ? "Created" : "Preview"}: {sum.fromSeason} to {sum.toSeason}</p>
            {sum.competitions.map((p) => (
              <div key={p.fromSeasonCompetitionId} className="rounded-xl border border-slate-200 p-3 text-sm">
                <p className="font-black text-slate-900">{p.name} <span className="font-semibold text-slate-500">{p.exists && !p.created ? "(already exists, skipped)" : p.created ? "(created as draft)" : "(new draft)"}</span></p>
                {p.warnings.map((w) => <p key={w} className="font-semibold text-amber-700">{w}</p>)}
                <p className="font-semibold text-slate-600">{p.teams.length} teams, no players copied.{p.entryDivisionId ? " New teams will start in the lowest division." : ""}</p>
                {p.teams.filter((t) => t.outcome !== "same" || (optOf(p.fromSeasonCompetitionId).stay ?? []).includes(t.teamId)).map((t) => {
                  const kept = (optOf(p.fromSeasonCompetitionId).stay ?? []).includes(t.teamId);
                  return (
                    <p key={t.teamId} className="flex flex-wrap items-center gap-2 font-semibold text-slate-700">
                      {t.name}: {kept ? "stays in its division" : t.outcome}
                      {!sum.applied && (
                        <label className="flex items-center gap-1 text-xs font-bold text-slate-500">
                          <input type="checkbox" checked={kept} onChange={(e) => {
                            const o = optOf(p.fromSeasonCompetitionId);
                            const stay = e.target.checked ? [...(o.stay ?? []), t.teamId] : (o.stay ?? []).filter((x) => x !== t.teamId);
                            const next = { ...opts, [p.fromSeasonCompetitionId]: { ...o, stay } };
                            setOpts(next); void run(false, next);
                          }} />
                          Keep in division
                        </label>
                      )}
                    </p>
                  );
                })}
              </div>
            ))}
            {sum.fees.length > 0 && (
              <div className="rounded-xl border border-slate-200 p-3 text-sm">
                <p className="font-black text-slate-900">Fees</p>
                {sum.fees.filter((f) => f.add.length).map((f) => <p key={f.id} className="font-semibold text-slate-700">{f.name}: {f.add.map((a) => `${a.role} ${money(a.amountCents)}`).join(", ")}</p>)}
                {sum.fees.every((f) => !f.add.length) && <p className="font-semibold text-slate-500">Nothing new to add.</p>}
              </div>
            )}
            {!sum.applied && <button className={btn} disabled={busy} onClick={async () => { if ((await askConfirm("Create the next season's draft competitions, teams and fees?"))) run(true); }}>Apply</button>}
          </div>
        )}

        <div className="space-y-3 rounded-2xl bg-white p-4 shadow">
          <p className="font-black text-slate-900">2. Member renewals</p>
          <p className="text-sm font-semibold text-slate-600">Ends last season&apos;s seasonal roles and queues renewal requests for {from ? Number(from) + 1 : "next season"}, with fees. Safe to preview first.</p>
          <div className="flex gap-2"><button className={btn} disabled={busy || !from} onClick={() => renew(true)}>Preview renewals</button>
            <button className={btn} disabled={busy || !ren?.dryRun} onClick={async () => { if ((await askConfirm("Queue renewals and end last season's roles?"))) renew(false); }}>Run renewals</button></div>
          {ren && <p className="text-sm font-bold text-slate-700">{ren.dryRun ? "Would end" : "Ended"} {ren.deactivatedAssignments} roles and {ren.dryRun ? "queue" : "queued"} {ren.createdRoleRequests} renewals ({ren.skippedExistingRoleRequests} already queued){ren.errors.length ? `, ${ren.errors.length} problems` : ""}.</p>}
        </div>

        <div className="space-y-3 rounded-2xl bg-white p-4 shadow">
          <p className="font-black text-slate-900">3. Age moves</p>
          <p className="text-sm font-semibold text-slate-600">Once next season&apos;s teams exist, works out which age team each player belongs in for {from ? Number(from) + 1 : "next season"} (age is the season year minus birth year) and adds them to it. Nobody is removed from last season&apos;s teams. Preview first.</p>
          <div className="flex gap-2"><button className={btn} disabled={busy || !from} onClick={() => ageRun(false)}>Preview age moves</button>
            <button className={btn} disabled={busy || !age || age.applied || !!age.notReady || !age.players.some((p) => p.toTeam)} onClick={async () => { if ((await askConfirm("Add these players to next season's teams?"))) ageRun(true); }}>Add players to teams</button></div>
          {age?.notReady && <p className="text-sm font-bold text-amber-700">{age.notReady}</p>}
          {age && !age.notReady && (
            <div className="space-y-2 text-sm">
              <p className="font-bold text-slate-700">{age.applied ? `Added ${age.placed} players (${age.alreadyThere} already there). ` : ""}{age.counts.stays} stay in their age group, {age.counts.moves} move up, {age.counts.agesOut} age out with nowhere to go, {age.counts.tooYoung} are too young, {age.counts.noDate} have no date of birth{age.counts.noTeam ? `, ${age.counts.noTeam} have no matching team yet` : ""}.</p>
              <ul className="max-h-72 space-y-0.5 overflow-auto font-semibold text-slate-700">
                {age.players.filter((p) => p.move.kind !== "stays").map((p) => (
                  <li key={p.memberId + p.fromTeam}>{p.name} ({p.fromTeam}): {p.move.kind === "moves" ? `${p.move.fromGroup} → ${p.move.toGroup}${p.toTeam ? ` · ${p.toTeam}` : " · no matching team"}` : p.move.kind === "ages-out" ? "too old for any age group on offer" : p.move.kind === "too-young" ? "too young for their group" : "no date of birth"}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
