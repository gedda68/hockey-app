"use client";

// Rep game extras on the live scoring screen: the shootout switch, the shootout itself when a game is drawn at full time,
// and finishing the game (which saves the result through the normal result route, so approval and ladders work as usual).
import { useState } from "react";
import { evaluateShootout, shootersPerSide } from "@/lib/competitions/shootoutRules";
import { newEventId, type ScorerEvent } from "@/lib/scoring/scorerRules";
import type { Ctx } from "@/components/admin/scorer/ScorerScreen";

type Confirm = { name: string; role: string; at: string };
type RepCtx = Ctx & { shootoutIfDrawn?: boolean; shooters?: number; resultStatus?: string | null; homeKeepers?: string[]; awayKeepers?: string[]; confirmations?: { home?: Confirm; away?: Confirm }; confirmationOverride?: unknown };

export default function RepGameControls({ base, ctx, events, score, reload }: { base: string; ctx: Ctx; events: ScorerEvent[]; score: { home: number; away: number }; reload: () => void }) {
  const rc = ctx as RepCtx;
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [shooter, setShooter] = useState("");
  const [keeper, setKeeper] = useState("");
  const [who, setWho] = useState<{ home: { name: string; role: string }; away: { name: string; role: string } }>({ home: { name: "", role: "Manager" }, away: { name: "", role: "Manager" } });
  const [override, setOverride] = useState("");
  const [pickKeepers, setPickKeepers] = useState<{ home: string[] | null; away: string[] | null }>({ home: null, away: null });

  const drawn = score.home === score.away;
  const on = rc.shootoutIfDrawn === true;
  const shots = events.filter((e) => e.kind === "shootout_goal" || e.kind === "shootout_miss");
  const state = evaluateShootout(shots.map((s) => ({ teamId: s.teamId, shooterId: s.memberId, scored: s.kind === "shootout_goal" })), ctx.homeTeamId, ctx.awayTeamId, rc.shooters ?? shootersPerSide(undefined));
  const needShootout = drawn && on;
  const homeK = rc.homeKeepers ?? [], awayK = rc.awayKeepers ?? [];
  const keepersSet = homeK.length >= 1 && awayK.length >= 1;
  const conf = rc.confirmations ?? {};
  const bothConfirmed = Boolean(conf.home && conf.away);
  const hasLive = events.length > 0;
  const needConfirm = hasLive && !bothConfirmed;
  const canFinish = !busy && keepersSet && (!needShootout || state.complete) && (!needConfirm || override.trim().length >= 5);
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
  async function saveKeepers(side: "home" | "away") {
    const list = pickKeepers[side];
    if (!list || list.length < 1) { setMsg("Pick one or two goalkeepers."); return; }
    setBusy(true); setMsg("");
    const r = await call(`${base}/scorer`, "PATCH", { keepers: { [side]: list } });
    setBusy(false); if (!r.ok) setMsg(r.error ?? ""); else setPickKeepers((k) => ({ ...k, [side]: null })); reload();
  }
  async function setOnField(side: "home" | "away", id: string) {
    setBusy(true); setMsg("");
    const r = await call(`${base}/scorer`, "PATCH", { onField: { [side]: id } });
    setBusy(false); if (!r.ok) setMsg(r.error ?? ""); reload();
  }
  async function confirmSide(side: "home" | "away") {
    const w = who[side];
    setBusy(true); setMsg("");
    const r = await call(`${base}/scorer`, "PATCH", { confirm: { side, name: w.name, role: w.role } });
    setBusy(false); if (!r.ok) setMsg(r.error ?? ""); reload();
  }
  async function unconfirm(side: "home" | "away") {
    setBusy(true); const r = await call(`${base}/scorer`, "PATCH", { unconfirm: side }); setBusy(false); if (!r.ok) setMsg(r.error ?? ""); reload();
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
    const r = await call(`${base}/result`, "PATCH", { result, setMatchStatusCompleted: true, ...(needConfirm ? { confirmationOverride: override.trim() } : {}) });
    setBusy(false); setMsg(r.ok ? "Result saved." : r.error ?? ""); reload();
  }

  const teamName = (id: string | null) => (id === ctx.homeTeamId ? ctx.homeTeamName : ctx.awayTeamName);
  const shooterList = state.nextTeamId ? played(state.nextTeamId) : [];
  // After the game, the shot is taken against one of the defending team's goalkeepers (at most 2).
  const defKeepers = state.nextTeamId === ctx.homeTeamId ? awayK : homeK;
  const keeperList = [...ctx.homeRoster, ...ctx.awayRoster].filter((p) => defKeepers.includes(p.memberId));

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

      <div className="rounded-xl border border-slate-200 p-3">
        <p className="text-sm font-black text-slate-900">Goalkeepers <span className="font-semibold text-slate-500">(each team has 1 or 2)</span></p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {(["home", "away"] as const).map((side) => {
            const squad = side === "home" ? ctx.homeRoster : ctx.awayRoster;
            const saved = side === "home" ? homeK : awayK;
            const pick = pickKeepers[side] ?? saved;
            const onField = side === "home" ? ctx.homeKeeperOnField : ctx.awayKeeperOnField;
            return (
              <div key={side}>
                <p className="text-xs font-black uppercase tracking-wide text-slate-500">{side === "home" ? ctx.homeTeamName : ctx.awayTeamName}</p>
                {saved.length === 0 && pickKeepers[side] === null && <p className="text-xs font-bold text-amber-700">Pick this team&apos;s goalkeepers to start.</p>}
                <ul className="mt-1 max-h-40 overflow-y-auto">
                  {squad.map((p) => (
                    <li key={p.memberId}><label className="flex items-center gap-2 py-0.5 text-sm"><input type="checkbox" checked={pick.includes(p.memberId)} disabled={busy || approved || (!pick.includes(p.memberId) && pick.length >= 2)} onChange={(e) => setPickKeepers((k) => ({ ...k, [side]: e.target.checked ? [...pick, p.memberId] : pick.filter((x) => x !== p.memberId) }))} /> {p.displayName}</label></li>
                  ))}
                </ul>
                {pickKeepers[side] !== null && <button disabled={busy} onClick={() => void saveKeepers(side)} className="mt-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-black text-white">Save goalkeepers</button>}
                {saved.length > 1 && pickKeepers[side] === null && (
                  <label className="mt-1 block text-xs font-bold text-slate-600">On the field now
                    <select value={onField ?? ""} onChange={(e) => void setOnField(side, e.target.value)} className="ml-2 rounded-lg border border-slate-300 px-2 py-1 text-sm">{saved.map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}</select>
                  </label>
                )}
                {saved.length === 1 && pickKeepers[side] === null && <p className="mt-1 text-xs font-bold text-slate-600">On the field: {nameOf(saved[0])}</p>}
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-slate-500">A bonus attempt is against the goalkeeper on the field. Change who is on the field when the keepers swap.</p>
      </div>

      {hasLive && (
        <div className="rounded-xl border border-slate-200 p-3">
          <p className="text-sm font-black text-slate-900">Both teams check the details</p>
          <p className="text-xs text-slate-500">A manager, coach or another person from each team looks through the events (use &ldquo;Show all&rdquo; above), fixes anything wrong, then confirms. Any change after that asks both teams to check again.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {(["home", "away"] as const).map((side) => {
              const c = conf[side];
              return (
                <div key={side} className="rounded-lg bg-slate-50 p-2">
                  <p className="text-xs font-black uppercase tracking-wide text-slate-500">{side === "home" ? ctx.homeTeamName : ctx.awayTeamName}</p>
                  {c ? (
                    <>
                      <p className="mt-1 text-sm font-bold text-emerald-700">Checked by {c.name} ({c.role})</p>
                      {!approved && <button disabled={busy} onClick={() => void unconfirm(side)} className="text-xs font-bold text-slate-600 underline">Withdraw</button>}
                    </>
                  ) : (
                    <div className="mt-1 space-y-1">
                      <input aria-label="Name" placeholder="Name" value={who[side].name} onChange={(e) => setWho((w) => ({ ...w, [side]: { ...w[side], name: e.target.value } }))} className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
                      <select aria-label="Role" value={who[side].role} onChange={(e) => setWho((w) => ({ ...w, [side]: { ...w[side], role: e.target.value } }))} className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"><option>Manager</option><option>Coach</option><option>Other team official</option></select>
                      <button disabled={busy || approved || who[side].name.trim().length < 2} onClick={() => void confirmSide(side)} className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-sm font-black text-white disabled:opacity-40">The details are right</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {needConfirm && (
            <label className="mt-2 block text-xs font-bold text-slate-600">Or finish without both teams (an administrator, with a reason)
              <input value={override} onChange={(e) => setOverride(e.target.value)} placeholder="Reason, e.g. team left before checking" className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
            </label>
          )}
        </div>
      )}

      <button disabled={!canFinish || approved} onClick={() => void finish()} className="w-full rounded-2xl bg-blue-700 px-3 py-4 text-base font-black text-white disabled:opacity-40">
        {approved ? "Result approved" : !keepersSet ? "Pick each team's goalkeepers first" : needShootout && !state.complete ? "Finish the shootout to save" : needConfirm && override.trim().length < 5 ? "Both teams confirm to finish" : `Finish game: save ${score.home} – ${score.away}`}
      </button>
      {msg && <p role="status" className="text-sm font-bold text-slate-700">{msg}</p>}
      <p className="text-xs text-slate-500">Saving the result uses the tournament&apos;s normal rules (approval, ladders). Everyone with a goal, save or card is counted as having played.</p>
    </section>
  );
}
