"use client";

// Rep game extras on the live scoring screen: the shootout switch, the shootout itself when a game is drawn at full time,
// and finishing the game (which saves the result through the normal result route, so approval and ladders work as usual).
import { useState } from "react";
import { evaluateShootout, shootersPerSide } from "@/lib/competitions/shootoutRules";
import { newEventId, type ScorerEvent } from "@/lib/scoring/scorerRules";
import type { Ctx } from "@/components/admin/scorer/ScorerScreen";

type RepCtx = Ctx & { shootoutIfDrawn?: boolean; shooters?: number; resultStatus?: string | null };

export default function RepGameControls({ base, ctx, events, score, reload }: { base: string; ctx: Ctx; events: ScorerEvent[]; score: { home: number; away: number }; reload: () => void }) {
  const rc = ctx as RepCtx;
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [shooter, setShooter] = useState("");
  const [keeper, setKeeper] = useState("");

  const drawn = score.home === score.away;
  const on = rc.shootoutIfDrawn === true;
  const shots = events.filter((e) => e.kind === "shootout_goal" || e.kind === "shootout_miss");
  const state = evaluateShootout(shots.map((s) => ({ teamId: s.teamId, shooterId: s.memberId, scored: s.kind === "shootout_goal" })), ctx.homeTeamId, ctx.awayTeamId, rc.shooters ?? shootersPerSide(undefined));
  const needShootout = drawn && on;
  const canFinish = !busy && (!needShootout || state.complete);
  const approved = rc.resultStatus === "approved";
  const nameOf = (id: string) => [...ctx.homeRoster, ...ctx.awayRoster].find((p) => p.memberId === id)?.displayName ?? id;
  const played = (teamId: string) => (teamId === ctx.homeTeamId ? ctx.homePlayed : ctx.awayPlayed) ?? (teamId === ctx.homeTeamId ? ctx.homeRoster : ctx.awayRoster);

  async function call(url: string, method: string, body: unknown): Promise<{ ok: boolean; error?: string }> {
    const r = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (!r) return { ok: false, error: "No signal. Try again." };
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ok: true } : { ok: false, error: j.error ?? "That didn't work." };
  }

  async function toggle(next: boolean) {
    setBusy(true); setMsg("");
    const r = await call(`${base}/scorer`, "PATCH", { shootoutIfDrawn: next });
    setBusy(false); if (!r.ok) setMsg(r.error ?? ""); reload();
  }
  async function shoot(scored: boolean) {
    if (!state.nextTeamId || !shooter) return;
    setBusy(true); setMsg("");
    const r = await call(`${base}/scorer/event`, "POST", { event: { eventId: newEventId(), kind: scored ? "shootout_goal" : "shootout_miss", teamId: state.nextTeamId, memberId: shooter, goalkeeperMemberId: keeper || null } });
    setBusy(false); if (!r.ok) setMsg(r.error ?? ""); else { setShooter(""); setKeeper(""); }
    reload();
  }
  async function undoLast() {
    const last = shots[shots.length - 1];
    if (!last) return;
    setBusy(true); const r = await call(`${base}/scorer/event`, "DELETE", { eventId: last.eventId }); setBusy(false);
    if (!r.ok) setMsg(r.error ?? ""); reload();
  }
  async function finish() {
    setBusy(true); setMsg("");
    const result: Record<string, number | null> = { homeScore: score.home, awayScore: score.away };
    if (needShootout) { result.shootoutHomeScore = state.scores.home; result.shootoutAwayScore = state.scores.away; }
    const r = await call(`${base}/result`, "PATCH", { result, setMatchStatusCompleted: true });
    setBusy(false); setMsg(r.ok ? "Result saved." : r.error ?? ""); reload();
  }

  const teamName = (id: string | null) => (id === ctx.homeTeamId ? ctx.homeTeamName : ctx.awayTeamName);
  const shooterList = state.nextTeamId ? played(state.nextTeamId) : [];
  const keeperList = state.nextTeamId ? played(state.nextTeamId === ctx.homeTeamId ? ctx.awayTeamId : ctx.homeTeamId) : [];

  return (
    <section className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4">
      <label className="flex items-start gap-3 text-sm font-bold text-slate-900">
        <input type="checkbox" className="mt-0.5 h-5 w-5" disabled={busy || approved} checked={on} onChange={(e) => void toggle(e.target.checked)} />
        <span>Shootout if this game is drawn at full time<span className="block text-xs font-semibold text-slate-500">Uses the competition&apos;s shootout rules: {rc.shooters ?? shootersPerSide(undefined)} shooters a side, then sudden death.</span></span>
      </label>

      {needShootout && (
        <div className="rounded-xl bg-slate-50 p-3">
          <p className="text-sm font-black text-slate-900">Shootout: {ctx.homeTeamName} {state.scores.home} – {state.scores.away} {ctx.awayTeamName}</p>
          {state.complete ? (
            <p className="mt-1 text-sm font-bold text-emerald-700">{teamName(state.winnerTeamId)} win the shootout.</p>
          ) : (
            <>
              <p className="mt-1 text-xs font-bold uppercase tracking-wide text-slate-500">Next shot: {teamName(state.nextTeamId)}</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <select aria-label="Shooter" value={shooter} onChange={(e) => setShooter(e.target.value)} className="rounded-xl border-2 border-slate-300 px-2 py-3 text-sm font-bold"><option value="">Shooter…</option>{shooterList.map((p) => <option key={p.memberId} value={p.memberId}>{p.displayName}</option>)}</select>
                <select aria-label="Goalkeeper" value={keeper} onChange={(e) => setKeeper(e.target.value)} className="rounded-xl border-2 border-slate-300 px-2 py-3 text-sm font-bold"><option value="">Goalkeeper…</option>{keeperList.map((p) => <option key={p.memberId} value={p.memberId}>{p.displayName}</option>)}</select>
                <button disabled={!shooter || busy} onClick={() => void shoot(true)} className="rounded-xl bg-emerald-600 px-3 py-4 text-sm font-black text-white disabled:opacity-40">Scored</button>
                <button disabled={!shooter || busy} onClick={() => void shoot(false)} className="rounded-xl bg-slate-700 px-3 py-4 text-sm font-black text-white disabled:opacity-40">Missed or saved</button>
              </div>
            </>
          )}
          {shots.length > 0 && (
            <>
              <ul className="mt-2 text-xs text-slate-600">{shots.map((s) => <li key={s.eventId}>{s.kind === "shootout_goal" ? "Scored" : "Missed"}: {nameOf(s.memberId)} ({teamName(s.teamId)})</li>)}</ul>
              <button onClick={() => void undoLast()} disabled={busy} className="mt-1 text-xs font-bold text-red-700 underline">Undo last shot</button>
            </>
          )}
          {state.issues.length > 0 && <p className="mt-2 text-xs font-semibold text-amber-800">{state.issues[0]}</p>}
        </div>
      )}

      <button disabled={!canFinish || approved} onClick={() => void finish()} className="w-full rounded-2xl bg-blue-700 px-3 py-4 text-base font-black text-white disabled:opacity-40">
        {approved ? "Result approved" : needShootout && !state.complete ? "Finish the shootout to save" : `Finish game: save ${score.home} – ${score.away}`}
      </button>
      {msg && <p role="status" className="text-sm font-bold text-slate-700">{msg}</p>}
      <p className="text-xs text-slate-500">Saving the result uses the tournament&apos;s normal rules (approval, ladders). Everyone with a goal, save or card is counted as having played.</p>
    </section>
  );
}
