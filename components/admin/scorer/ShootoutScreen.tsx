"use client";

// The after-game shootout screen, for league matches and for rep tournament games.
// One shot at a time on big buttons: who shoots, which of the other team's (one or two) goalkeepers faces it, scored or not.
// The rules (shooters a side, then sudden death one for one) come from lib/competitions/shootoutRules.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Loader2, Undo2 } from "lucide-react";
import { evaluateShootout, shootersPerSide } from "@/lib/competitions/shootoutRules";
import { newEventId, scoreFromEvents, type ScorerEvent } from "@/lib/scoring/scorerRules";

type P = { memberId: string; displayName: string; jerseyNumber?: number | null; isGoalkeeper?: boolean };
type SCtx = {
  homeTeamId: string; awayTeamId: string; homeTeamName: string; awayTeamName: string;
  homeRoster: P[]; awayRoster: P[]; homePlayed: P[] | null; awayPlayed: P[] | null;
  matchEvents: ScorerEvent[]; shooters?: number; finals?: { shooters: number } | null; resultStatus?: string | null;
};

export default function ShootoutScreen({ base, ctxUrl, eventUrl, backHref, backLabel, saveResult }: {
  base: string; ctxUrl: string; eventUrl: string; backHref: string; backLabel: string;
  /** League matches save the shootout into the result here; rep games are finished on the game screen (which needs both teams' check). */
  saveResult?: boolean;
}) {
  const [ctx, setCtx] = useState<SCtx | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [shooter, setShooter] = useState("");
  const [keeper, setKeeper] = useState("");

  const load = useCallback(async () => {
    const r = await fetch(ctxUrl, { credentials: "include" }).catch(() => null);
    if (!r) { setErr("No signal. Try again."); return; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setErr(j.error ?? "Couldn't open the match."); else { setErr(""); setCtx(j as SCtx); }
  }, [ctxUrl]);
  useEffect(() => { (async () => { await load(); })(); }, [load]);

  if (!ctx) return <p className="flex items-center gap-2 p-6 text-slate-500">{err ? <span className="text-red-700">{err}</span> : <><Loader2 className="h-4 w-4 animate-spin" /> Opening shootout…</>}</p>;

  const events = ctx.matchEvents ?? [];
  const score = scoreFromEvents(events, ctx.homeTeamId, ctx.awayTeamId);
  const shots = events.filter((e) => e.kind === "shootout_goal" || e.kind === "shootout_miss");
  const n = ctx.shooters ?? ctx.finals?.shooters ?? shootersPerSide(undefined);
  const state = evaluateShootout(shots.map((s) => ({ teamId: s.teamId, shooterId: s.memberId, scored: s.kind === "shootout_goal" })), ctx.homeTeamId, ctx.awayTeamId, n);
  const approved = ctx.resultStatus === "approved";
  const teamName = (id: string | null) => (id === ctx.homeTeamId ? ctx.homeTeamName : ctx.awayTeamName);
  const everyone = [...ctx.homeRoster, ...ctx.awayRoster];
  const nameOf = (id: string) => everyone.find((p) => p.memberId === id)?.displayName ?? id;
  const squad = (teamId: string) => (teamId === ctx.homeTeamId ? ctx.homePlayed : ctx.awayPlayed) ?? (teamId === ctx.homeTeamId ? ctx.homeRoster : ctx.awayRoster);
  const keepersOf = (teamId: string) => squad(teamId).filter((p) => p.isGoalkeeper);

  const next = state.nextTeamId;
  const defending = next ? (next === ctx.homeTeamId ? ctx.awayTeamId : ctx.homeTeamId) : null;
  const defKeepers = defending ? keepersOf(defending) : [];
  const gk = keeper || (defKeepers.length === 1 ? defKeepers[0].memberId : "");
  const already = new Set(shots.filter((s) => s.teamId === next).map((s) => s.memberId));
  const pool = next ? squad(next) : [];
  const available = pool.filter((p) => !already.has(p.memberId));
  const shooterList = available.length ? available : pool; // when everyone has shot, the list starts again

  async function send(method: "POST" | "DELETE", body: unknown) {
    setBusy(true); setMsg("");
    const r = await fetch(eventUrl, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (!r) { setMsg("No signal. Try again."); return false; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "That didn't work."); return false; }
    return true;
  }
  async function shoot(scored: boolean) {
    if (!next || !shooter || !gk) return;
    const ok = await send("POST", { event: { eventId: newEventId(), kind: scored ? "shootout_goal" : "shootout_miss", teamId: next, memberId: shooter, goalkeeperMemberId: gk } });
    if (ok) { setShooter(""); setKeeper(""); }
    await load();
  }
  async function undo() {
    const last = shots[shots.length - 1];
    if (!last) return;
    await send("DELETE", { eventId: last.eventId });
    await load();
  }
  async function save() {
    // The shootout as the result routes read it: goals in the first round, then the sudden-death pairs.
    const first = { home: 0, away: 0 };
    const sudden: { home: boolean; away: boolean }[] = [];
    shots.forEach((s, i) => {
      const side = s.teamId === ctx!.homeTeamId ? "home" : "away";
      const goal = s.kind === "shootout_goal";
      if (i < 2 * n) { if (goal) first[side] += 1; return; }
      const pair = Math.floor((i - 2 * n) / 2);
      sudden[pair] = sudden[pair] ?? { home: false, away: false };
      sudden[pair][side] = goal;
    });
    setBusy(true); setMsg("");
    const r = await fetch(`${base}/result`, {
      method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ result: { homeScore: score.home, awayScore: score.away, shootoutHomeScore: state.scores.home, shootoutAwayScore: state.scores.away }, shootoutRounds: { first, suddenDeath: sudden } }),
    }).catch(() => null);
    setBusy(false);
    if (!r) { setMsg("No signal. Try again."); return; }
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? "Shootout saved to the result." : j.error ?? "That didn't work.");
    await load();
  }

  const dots = (teamId: string) => shots.filter((s) => s.teamId === teamId);

  return (
    <div className="mx-auto max-w-2xl space-y-3 p-3 pb-24">
      <Link href={backHref} className="inline-flex items-center gap-1 text-sm font-bold text-slate-600"><ArrowLeft className="h-4 w-4" /> {backLabel}</Link>
      <div className="rounded-2xl bg-slate-900 p-4 text-white">
        <p className="text-xs font-black uppercase tracking-wide text-slate-300">Shootout after full time ({score.home} – {score.away}) · {n} shooters a side, then sudden death</p>
        <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <p className="text-right text-base font-black">{ctx.homeTeamName}</p>
          <p className="text-4xl font-black tabular-nums">{state.scores.home} – {state.scores.away}</p>
          <p className="text-base font-black">{ctx.awayTeamName}</p>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
          {[ctx.homeTeamId, ctx.awayTeamId].map((t) => (
            <p key={t} className={`flex flex-wrap gap-1 ${t === ctx.homeTeamId ? "justify-end" : ""}`}>
              {dots(t).map((s) => <span key={s.eventId} title={nameOf(s.memberId)} className={`h-4 w-4 rounded-full ${s.kind === "shootout_goal" ? "bg-emerald-400" : "bg-slate-500"}`} />)}
            </p>
          ))}
        </div>
      </div>

      {approved && <p className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-900">This result has been approved, so the shootout can&apos;t be changed.</p>}

      {state.complete ? (
        <div className="rounded-2xl bg-emerald-50 p-4 text-emerald-900">
          <p className="text-lg font-black">{teamName(state.winnerTeamId)} win the shootout {state.scores.home}–{state.scores.away}.</p>
        </div>
      ) : next && !approved ? (
        <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4">
          <p className="text-sm font-black uppercase tracking-wide text-slate-500">Next shot: {teamName(next)} · {state.stage === "set1" ? `shot ${already.size + 1} of ${n}` : "sudden death"}</p>
          <div>
            <p className="mb-1 text-xs font-black uppercase tracking-wide text-slate-500">Shooter</p>
            <div className="grid grid-cols-2 gap-2">
              {shooterList.map((p) => (
                <button key={p.memberId} onClick={() => setShooter(p.memberId)} className={`rounded-xl border-2 px-3 py-3 text-left text-sm font-bold ${shooter === p.memberId ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 text-slate-800"}`}>
                  {p.jerseyNumber != null ? `${p.jerseyNumber} ` : ""}{p.displayName}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1 text-xs font-black uppercase tracking-wide text-slate-500">Goalkeeper facing the shot ({teamName(defending)})</p>
            {defKeepers.length === 0 ? (
              <p className="rounded-xl bg-amber-50 p-2 text-sm font-bold text-amber-900">{teamName(defending)} has no goalkeeper named. Add one in the match line-up (or game goalkeepers) first.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {defKeepers.map((k) => (
                  <button key={k.memberId} onClick={() => setKeeper(k.memberId)} className={`rounded-xl border-2 px-3 py-3 text-left text-sm font-bold ${gk === k.memberId ? "border-violet-700 bg-violet-700 text-white" : "border-slate-200 text-slate-800"}`}>{k.displayName}</button>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button disabled={!shooter || !gk || busy} onClick={() => void shoot(true)} className="rounded-2xl bg-emerald-600 px-3 py-6 text-base font-black text-white disabled:opacity-40">Scored</button>
            <button disabled={!shooter || !gk || busy} onClick={() => void shoot(false)} className="rounded-2xl bg-slate-700 px-3 py-6 text-base font-black text-white disabled:opacity-40">Missed or saved</button>
          </div>
        </div>
      ) : null}

      {state.issues.length > 0 && <p className="rounded-xl bg-amber-50 p-2 text-xs font-semibold text-amber-900">{state.issues[0]}</p>}
      {msg && <p role="status" className="rounded-xl bg-slate-100 p-2 text-sm font-bold text-slate-800">{msg}</p>}

      {shots.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">Shots so far</p>
          <ol className="mt-1 space-y-0.5 text-sm text-slate-700">
            {shots.map((s, i) => <li key={s.eventId}>{i + 1}. {nameOf(s.memberId)} ({teamName(s.teamId)}) v {s.goalkeeperMemberId ? nameOf(s.goalkeeperMemberId) : "keeper not recorded"}: <strong>{s.kind === "shootout_goal" ? "scored" : "missed"}</strong></li>)}
          </ol>
          {!approved && <button disabled={busy} onClick={() => void undo()} className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-red-700"><Undo2 className="h-4 w-4" /> Undo last shot</button>}
        </div>
      )}

      {saveResult ? (
        <button disabled={!state.complete || busy || approved} onClick={() => void save()} className="w-full rounded-2xl bg-slate-900 px-3 py-4 text-base font-black text-white disabled:opacity-40">
          {state.complete ? `Save shootout ${state.scores.home} – ${state.scores.away} to the result` : "Finish the shootout to save"}
        </button>
      ) : (
        <Link href={backHref} className="block w-full rounded-2xl bg-slate-900 px-3 py-4 text-center text-base font-black text-white">Back to the game to finish it</Link>
      )}
    </div>
  );
}
