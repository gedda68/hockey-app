"use client";
// Finals: create every finals game up front with placeholder teams, then confirm each fill as results come in.
// What fills a place is worked out from the ladder and results; nothing changes until an administrator confirms.

import { askConfirm } from "@/lib/ui/dialogs";
import { use, useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";

import BackLink from "@/components/ui/BackLink";
import SeasonFormatPanel from "@/components/admin/SeasonFormatPanel";
import PromotionRelegationPanel from "@/components/admin/PromotionRelegationPanel";
type Comp = { seasonCompetitionId: string; competitionName?: string; season?: string };
interface Game { fixtureId: string; finals?: { game: number; name: string; week: number; grandFinal: boolean; tiebreak?: "ladder" | "shootout"; discipline?: "field" | "indoor" }; homeLabel: string; awayLabel: string; scheduledStart?: string | null; venueName?: string | null; placeholder: boolean; result?: unknown }
interface Proposal { fixtureId: string; game: number; gameName: string; side: "home" | "away"; fromLabel: string; toLabel: string; because: string }
interface Data { teamCount: number; plan?: { qualifiers: number; games: unknown[] } | null; regularSeasonDone: boolean; games: Game[]; proposals: Proposal[]; blocked: { fixtureId: string; message: string }[]; waitingFor: string }

const inp = "rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";
const when = (s?: string | null) => (s ? new Date(s).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" }) : "Not scheduled");

export default function FinalsPage({ params }: { params: Promise<{ associationId: string }> }) {
  const { associationId } = use(params);
  const [comps, setComps] = useState<Comp[]>([]);
  const [scId, setScId] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [gf, setGf] = useState("");
  const [tiebreak, setTiebreak] = useState<"ladder" | "shootout">("shootout");
  const [discipline, setDiscipline] = useState<"field" | "indoor">("field");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch(`/api/admin/associations/${associationId}/season-competitions`).then((r) => r.json()).then((d) => setComps(d.seasonCompetitions ?? [])).catch(() => undefined);
  }, [associationId]);

  const load = useCallback(async (id: string) => {
    if (!id) { setData(null); return; }
    const res = await fetch(`/api/admin/season-competitions/${encodeURIComponent(id)}/finals`);
    const d = await res.json().catch(() => ({}));
    if (res.ok) setData(d); else { setData(null); setErr(d.error ?? "Could not load"); }
  }, []);

  async function post(body: Record<string, unknown>, done: string) {
    setErr(""); setMsg("");
    const res = await fetch(`/api/admin/season-competitions/${encodeURIComponent(scId)}/finals`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(d.error ?? "Could not save"); return; }
    setMsg(done); load(scId);
  }


  const rulesUi = (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="block text-xs font-black uppercase text-slate-500">If a final is drawn
        <select className={inp + " mt-1 block w-full"} value={tiebreak} onChange={(e) => setTiebreak(e.target.value as "ladder" | "shootout")}>
          <option value="shootout">Shootout</option>
          <option value="ladder">Better regular-season ladder position goes through</option>
        </select>
      </label>
      <label className="block text-xs font-black uppercase text-slate-500">Hockey
        <select className={inp + " mt-1 block w-full"} value={discipline} onChange={(e) => setDiscipline(e.target.value as "field" | "indoor")} disabled={tiebreak === "ladder"}>
          <option value="field">Field (5 shooters a side)</option>
          <option value="indoor">Indoor (3 shooters a side)</option>
        </select>
      </label>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Competitions" title="Finals" subtitle="Every finals game is on the draw from the start. Teams fill in as results land, once you confirm." />
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <BackLink href={`/admin/associations/${associationId}/draw-generator`}>Back to the draw generator</BackLink>
        <select className={inp + " w-full"} aria-label="Competition" value={scId} onChange={(e) => { setScId(e.target.value); setMsg(""); setErr(""); load(e.target.value); }}>
          <option value="">Choose a competition…</option>
          {comps.map((c) => <option key={c.seasonCompetitionId} value={c.seasonCompetitionId}>{`${c.competitionName ?? c.seasonCompetitionId} ${c.season ?? ""}`.trim()}</option>)}
        </select>
        {err && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{err}</p>}
        {msg && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">{msg}</p>}
        {scId && data && !data.games.length && <SeasonFormatPanel key={scId} url={`/api/admin/season-competitions/${encodeURIComponent(scId)}`} teamCount={data.teamCount} onSaved={() => load(scId)} />}
        {scId && <PromotionRelegationPanel key={`pr-${scId}`} url={`/api/admin/season-competitions/${encodeURIComponent(scId)}`} />}

        {data && data.games.length === 0 && (
          <div className="space-y-2 rounded-2xl bg-white p-4 shadow">
            <p className="text-sm font-bold text-slate-700">{data.teamCount} teams in the regular season. Finals are created for the top {data.plan?.qualifiers ?? 0}. Change the format under Season length and finals on the competition.</p>
            {rulesUi}
            <label className="block text-xs font-black uppercase text-slate-500">Grand final date<input type="date" className={inp + " mt-1 block"} value={gf} onChange={(e) => setGf(e.target.value)} /></label>
            <button className={btn} disabled={!gf} onClick={() => post({ action: "create", grandFinalDate: gf, tiebreak, discipline }, "Finals created. They stay unpublished until you publish them.")}>Create finals games</button>
          </div>
        )}

        {data && data.games.length > 0 && (
          <>
            {!data.games.some((g) => g.result) && (
              <div className="space-y-2 rounded-2xl bg-white p-4 shadow">
                {rulesUi}
                <button className={btn} onClick={() => post({ action: "rules", tiebreak, discipline }, "Draw rule saved for the games not yet played.")}>Save draw rule</button>
                <p className="text-xs font-semibold text-slate-500">Now: {data.games[0].finals?.tiebreak === "ladder" ? "settled by ladder position" : `shootout, ${data.games[0].finals?.discipline === "indoor" ? "3" : "5"} shooters a side`}.</p>
              </div>
            )}
            {data.proposals.length > 0 && (
              <div className="space-y-2 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
                <p className="font-black text-amber-900">Ready to confirm</p>
                {data.proposals.map((p) => <p key={`${p.fixtureId}${p.side}`} className="text-sm font-semibold text-amber-900">{p.gameName}: {p.because} is <b>{p.toLabel}</b></p>)}
                <button className={btn} onClick={() => post({ action: "confirm" }, "Teams filled in.")}>Confirm all</button>
              </div>
            )}
            {data.proposals.length === 0 && data.waitingFor && <p className="text-sm font-semibold text-slate-500">Waiting for {data.waitingFor}.</p>}
            {data.blocked.map((b) => <p key={b.fixtureId} className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{b.message}</p>)}
            {data.games.map((g) => (
              <div key={g.fixtureId} className="rounded-2xl bg-white p-4 shadow">
                <p className="text-xs font-black uppercase text-slate-500">{g.finals?.name} · {when(g.scheduledStart)}{g.venueName ? ` · ${g.venueName}` : ""}</p>
                <p className="font-black text-slate-900">{g.homeLabel} <span className="font-semibold text-slate-400">v</span> {g.awayLabel}</p>
              </div>
            ))}
            {!data.games.some((g) => g.result) && <button className="text-xs font-black uppercase text-red-700" onClick={async () => { if ((await askConfirm("Remove all finals games? Nothing has been played."))) post({ action: "remove" }, "Finals removed."); }}>Remove finals games</button>}
          </>
        )}
      </div>
    </div>
  );
}
