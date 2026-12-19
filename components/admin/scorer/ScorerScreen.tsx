// The phone scorer screen (shared by league matches and rep tournament games): big buttons to record goals, assists, cards, saves and penalty corners as they happen.
// Changes are saved one at a time and wait on the phone when there is no signal, then send when it returns.

"use client";

import { askText } from "@/lib/ui/dialogs";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import SuggestionStrip from "@/components/admin/scorer/SuggestionStrip";
import { ArrowLeft, Loader2, Undo2 } from "lucide-react";

import {
  applyOps, clockLabel, clockMinute, clockNextPeriod, clockSetMinute, clockStart, clockStop, enqueueUndo, newClock, newEventId, QUICK_LABEL,
  scoreFromEvents, type QuickKind, type ScorerClock, type ScorerEvent, type ScorerOp,
} from "@/lib/scoring/scorerRules";
import { loadMatchCache, saveMatchCache } from "@/lib/scoring/offlineCtx";
import { earnsBonusAttempt, pendingBonusAttempts, bonusSummary } from "@/lib/competitions/bonusGoal";
import { CARD_DURATIONS, hasDuration, isCard, isTeamEvent } from "@/lib/competitions/eventKinds";
import { CARD_REASON_SUGGESTIONS } from "@/lib/competitions/cardReasons";
import type { PenaltyCornerOutcome } from "@/types";

type QE = Omit<ScorerEvent, "eventId" | "period" | "minute"> & { eventId?: string };
const KIND_LABEL: Record<string, string> = { ...QUICK_LABEL, bonus_goal: "Bonus goal", bonus_miss: "Bonus attempt missed" };
const isBonus = (k: string) => k === "bonus_goal" || k === "bonus_miss";

type Player = { memberId: string; displayName: string; jerseyNumber?: number | null; isPlayer?: boolean; isGoalkeeper?: boolean };
/** homePlayed / awayPlayed: who played, from the match line-up; null when no line-up has been recorded. */
export type Ctx = { homeTeamId: string; awayTeamId: string; homeTeamName: string; awayTeamName: string; homeRoster: Player[]; awayRoster: Player[]; homePlayed: Player[] | null; awayPlayed: Player[] | null; matchEvents: ScorerEvent[]; /** The optional bonus goal rule is on for this match. */ bonusGoal?: boolean; /** Rep games: the goalkeeper currently on the field for each team. */ homeKeeperOnField?: string | null; awayKeeperOnField?: string | null };

const BUTTONS: { kind: QuickKind; tone: string }[] = [
  { kind: "goal", tone: "bg-emerald-600 text-white" },
  { kind: "penalty_corner", tone: "bg-sky-600 text-white" },
  { kind: "long_corner", tone: "bg-cyan-600 text-white" },
  { kind: "circle_entry", tone: "bg-indigo-600 text-white" },
  { kind: "gk_save", tone: "bg-slate-700 text-white" },
  { kind: "green_card", tone: "bg-green-500 text-white" },
  { kind: "yellow_card", tone: "bg-yellow-400 text-slate-900" },
  { kind: "red_card", tone: "bg-red-600 text-white" },
  { kind: "penalty_stroke_goal", tone: "bg-emerald-800 text-white" },
];

const OUTCOMES: { value: PenaltyCornerOutcome; label: string }[] = [
  { value: "goal", label: "Goal" }, { value: "saved", label: "Saved" }, { value: "missed", label: "Missed" }, { value: "cleared", label: "Cleared" }, { value: "short_corner_lost", label: "Lost" },
];

/** What the scorer is part-way through choosing. */
type Draft =
  | { step: "team"; kind: QuickKind }
  | { step: "outcome"; teamId: string }
  | { step: "player"; kind: QuickKind; teamId: string; viaCorner?: boolean }
  | { step: "assist"; teamId: string; scorerId: string; viaCorner?: boolean }
  /** A penalty stroke: was it awarded from open play or from a penalty corner? (Only asked when the bonus goal rule is on.) */
  | { step: "strokeOrigin"; teamId: string; memberId: string }
  /** Bonus goal rule: the scorer's one attempt against the opposing keeper. */
  | { step: "bonus"; teamId: string; scorerId: string; forEventId: string }
  /** Cards: the length (green and yellow) and the reason. */
  | { step: "card"; kind: "green_card" | "yellow_card" | "red_card"; teamId: string; memberId: string }
  /** After the game: ask when each event happened. */
  | { step: "when"; events: QE[]; period: number; minute: string };

export type ScorerScreenProps = {
  /** Base URL of the API for this match (the league match routes, or the rep game routes). */
  base: string;
  ctxUrl: string;
  eventUrl: string;
  storeKey: string;
  backHref: string;
  backLabel?: string;
  /** The "what the AI thinks happened" strip only exists for league matches. */
  suggestions?: boolean;
  /** Extra panels for the game (rep games: shootout switch and finishing the game). */
  renderExtra?: (x: { ctx: Ctx; events: ScorerEvent[]; score: { home: number; away: number }; reload: () => void }) => React.ReactNode;
};

export default function ScorerScreen(props: ScorerScreenProps) {
  // useSearchParams needs a Suspense boundary above it.
  return (
    <Suspense fallback={<p className="flex items-center gap-2 p-6 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Opening match…</p>}>
      <ScorerMatch {...props} />
    </Suspense>
  );
}

function ScorerMatch({ base, ctxUrl, eventUrl, storeKey, backHref, backLabel = "Matches", suggestions = false, renderExtra }: ScorerScreenProps) {
  const search = useSearchParams();

  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [saved, setSaved] = useState<ScorerEvent[]>([]);
  const [queue, setQueue] = useState<ScorerOp[]>([]);
  // The queue lives in a ref as well, so the sender always sees the very latest list.
  const queueRef = useRef<ScorerOp[]>([]);
  const updateQueue = useCallback((fn: (q: ScorerOp[]) => ScorerOp[]) => { queueRef.current = fn(queueRef.current); setQueue(queueRef.current); }, []);
  const [clock, setClock] = useState<ScorerClock>(newClock());
  const [now, setNow] = useState(() => Date.now());
  const [draft, setDraft] = useState<Draft | null>(null);
  // Keep the page behind from scrolling while a choosing sheet is open.
  const sheetOpen = draft !== null;
  useEffect(() => {
    if (!sheetOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [sheetOpen]);
  // A game that has already been played: events are entered afterwards, each with the time it happened.
  const [late, setLate] = useState(search.get("late") === "1");
  const lastWhen = useRef({ period: 1 });
  const [error, setError] = useState<string | null>(null);
  // No signal: the last match details are shown and changes wait on this phone.
  const [offline, setOffline] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const sending = useRef(false);

  // Restore what was on this phone (clock and anything not yet sent).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storeKey);
      if (raw) { const s = JSON.parse(raw); if (s.clock) setClock(s.clock); if (Array.isArray(s.queue)) updateQueue(() => s.queue); }
    } catch { /* a fresh start is fine */ }
  }, [storeKey, updateQueue]);
  useEffect(() => { try { localStorage.setItem(storeKey, JSON.stringify({ clock, queue })); } catch { /* storage may be off */ } }, [storeKey, clock, queue]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const loadServer = useCallback(async () => {
    const r = await fetch(ctxUrl, { credentials: "include" }).catch(() => null);
    if (!r) {
      // No signal. Open from the last details this tab loaded, if there are any.
      setOffline(true);
      const c = loadMatchCache<Ctx & { matchEvents?: ScorerEvent[] }>(typeof sessionStorage === "undefined" ? null : sessionStorage, storeKey);
      if (c) { setCtx((cur) => cur ?? c.value); setSaved((cur) => (cur.length ? cur : ((c.value.matchEvents ?? []) as ScorerEvent[]))); }
      return;
    }
    setOffline(false);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error || "Couldn't open this match."); return; }
    setCtx(j as Ctx);
    setSaved((j.matchEvents ?? []) as ScorerEvent[]);
    saveMatchCache(typeof sessionStorage === "undefined" ? null : sessionStorage, storeKey, j);
    setError(null);
  }, [ctxUrl, storeKey]);
  // The service worker keeps the scorer screen itself (not match data) so it can reopen with no signal.
  useEffect(() => { try { void navigator.serviceWorker?.register("/sw.js", { scope: "/" }); } catch { /* not supported */ } }, []);
  useEffect(() => { loadServer(); const t = setInterval(loadServer, 20000); return () => clearInterval(t); }, [loadServer]);

  // Send waiting changes in order. A network problem keeps them; a refusal drops that one and says why.
  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      for (;;) {
        const next = queueRef.current[0];
        if (!next) break;
        const res = await fetch(eventUrl, {
          method: next.op === "add" ? "POST" : "DELETE", credentials: "include", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(next.op === "add" ? { event: next.event } : { eventId: next.eventId }),
        }).catch(() => null);
        if (!res) break; // no signal: try again later
        if (!res.ok && res.status >= 500) break;
        if (!res.ok) { const j = await res.json().catch(() => ({})); toast.error(j.error || "That change was refused"); }
        const sentKey = JSON.stringify(next);
        updateQueue((cur) => { const i = cur.findIndex((x) => JSON.stringify(x) === sentKey); return i < 0 ? cur : [...cur.slice(0, i), ...cur.slice(i + 1)]; });
      }
    } finally { sending.current = false; loadServer(); }
  }, [eventUrl, loadServer, updateQueue]);
  useEffect(() => { if (queue.length) flush(); }, [queue.length, flush]);
  useEffect(() => { const on = () => flush(); window.addEventListener("online", on); const t = setInterval(on, 15000); return () => { window.removeEventListener("online", on); clearInterval(t); }; }, [flush]);

  const events = useMemo(() => applyOps(saved, queue), [saved, queue]);
  const score = ctx ? scoreFromEvents(events, ctx.homeTeamId, ctx.awayTeamId) : { home: 0, away: 0 };

  const nameOf = useCallback((id: string) => {
    if (!ctx) return id;
    const p = [...(ctx.homePlayed ?? []), ...(ctx.awayPlayed ?? []), ...ctx.homeRoster, ...ctx.awayRoster].find((x) => x.memberId === id);
    return p ? `${p.jerseyNumber != null ? `#${p.jerseyNumber} ` : ""}${p.displayName}` : id;
  }, [ctx]);
  const teamName = (id: string) => (ctx ? (id === ctx.homeTeamId ? ctx.homeTeamName : ctx.awayTeamName) : id);

  const queueEvents = (e: QE[], period: number, minute: number | null) => {
    updateQueue((q) => [...q, ...e.map((x) => ({ op: "add" as const, event: { ...x, eventId: x.eventId ?? newEventId(), period, minute } as ScorerEvent }))]);
    // A field goal earns the scorer one bonus attempt when the rule is on.
    const earned = ctx?.bonusGoal ? e.find((x) => earnsBonusAttempt(x)) : undefined;
    setDraft(earned?.eventId ? { step: "bonus", teamId: earned.teamId, scorerId: earned.memberId, forEventId: earned.eventId } : null);
    if (navigator.vibrate) navigator.vibrate(30);
  };
  const record = (e: QE[]) => {
    // After the game there is no running clock, so ask when it happened.
    if (late) { setDraft({ step: "when", events: e, period: lastWhen.current.period, minute: "" }); return; }
    queueEvents(e, clock.period, clockMinute(clock, Date.now()));
  };

  // Only people who played: from the match line-up when there is one, otherwise the team's roster.
  const lineupFor = (teamId: string) => (ctx ? (teamId === ctx.homeTeamId ? ctx.homePlayed : ctx.awayPlayed) : null);
  const players = (teamId: string): Player[] => lineupFor(teamId) ?? (ctx ? (teamId === ctx.homeTeamId ? ctx.homeRoster : ctx.awayRoster) : []).filter((p) => p.isPlayer !== false);
  const noLineup = (teamId: string) => lineupFor(teamId) === null;

  const keepersOf = (scoringTeamId: string): Player[] => {
    const other = ctx ? (scoringTeamId === ctx.homeTeamId ? ctx.awayTeamId : ctx.homeTeamId) : "";
    const list = players(other);
    // In a game-time attempt the keeper is the one on the field.
    const onField = ctx ? (other === ctx.homeTeamId ? ctx.homeKeeperOnField : ctx.awayKeeperOnField) : null;
    const field = onField ? list.find((p) => p.memberId === onField) ?? [...ctx!.homeRoster, ...ctx!.awayRoster].find((p) => p.memberId === onField) : undefined;
    if (field) return [field];
    const gk = list.filter((p) => p.isGoalkeeper);
    return gk.length ? gk : list;
  };
  const takeBonus = (d: Extract<Draft, { step: "bonus" }>, scored: boolean, keeperId: string | null) =>
    record([{ kind: scored ? "bonus_goal" : "bonus_miss", teamId: d.teamId, memberId: d.scorerId, forEventId: d.forEventId, goalkeeperMemberId: keeperId }]);

  const tapPlayer = (d: Extract<Draft, { step: "player" }>, p: Player) => {
    if (d.kind === "goal") { setDraft({ step: "assist", teamId: d.teamId, scorerId: p.memberId, viaCorner: d.viaCorner }); return; }
    if (isCard(d.kind)) { setDraft({ step: "card", kind: d.kind as "green_card" | "yellow_card" | "red_card", teamId: d.teamId, memberId: p.memberId }); return; }
    if (d.kind === "penalty_stroke_goal" && ctx?.bonusGoal) { setDraft({ step: "strokeOrigin", teamId: d.teamId, memberId: p.memberId }); return; }
    record([{ kind: d.kind, teamId: d.teamId, memberId: p.memberId }]);
  };
  const finishGoal = (d: Extract<Draft, { step: "assist" }>, assistId: string | null) => {
    const goal: QE = { kind: "goal", teamId: d.teamId, memberId: d.scorerId, assistMemberId: assistId, notes: d.viaCorner ? "Penalty corner" : null, origin: d.viaCorner ? "penalty_corner" : "field", eventId: newEventId() };
    record(d.viaCorner ? [{ kind: "penalty_corner", teamId: d.teamId, memberId: "", outcome: "goal" }, goal] : [goal]);
  };

  if (error && !ctx) return <div className="mx-auto max-w-xl p-6"><p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p><Link href={backHref} className="mt-4 inline-block font-semibold underline">Back</Link></div>;
  if (!ctx) return <p className="flex items-center gap-2 p-6 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Opening match…</p>;

  const recent = showAll ? [...events].reverse() : [...events].reverse().slice(0, 8);
  const bonusSum = bonusSummary(events);
  const waiting = ctx.bonusGoal ? pendingBonusAttempts(events) : [];
  const running = clock.runningSince != null;

  return (
    <div className="mx-auto max-w-xl space-y-4 p-3 pb-24 sm:p-6">
      <Link href={backHref} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600"><ArrowLeft className="h-4 w-4" /> {backLabel}</Link>

      {/* Score and clock */}
      <section className="rounded-3xl bg-slate-900 p-4 text-white shadow-lg">
        <div className="flex items-center justify-between gap-2 text-center">
          <span className="min-w-0 flex-1 truncate text-sm font-bold">{ctx.homeTeamName}</span>
          <span className="text-4xl font-black tabular-nums">{score.home} – {score.away}</span>
          <span className="min-w-0 flex-1 truncate text-sm font-bold">{ctx.awayTeamName}</span>
        </div>
        {bonusSum.goals > 0 && <p className="mt-1 text-center text-xs font-bold text-violet-300">Includes {bonusSum.goals} bonus goal{bonusSum.goals === 1 ? "" : "s"}</p>}
        {late ? (
          <div className="mt-3 rounded-2xl bg-white/10 p-3 text-sm font-semibold">
            Entering a game that has been played. You will be asked the period and minute for each event.
            <button onClick={() => setLate(false)} className="mt-2 block text-xs text-slate-300 underline">This game is live: use the clock</button>
          </div>
        ) : (
          <>
          <div className="mt-3 flex items-center justify-between gap-2">
            <div>
              <p className="text-3xl font-black tabular-nums">{clockLabel(clock, now)}</p>
              <p className="text-xs font-semibold text-slate-300">Period {clock.period}</p>
            </div>
            <div className="flex gap-2">
              {running
                ? <button onClick={() => setClock((c) => clockStop(c, Date.now()))} className="rounded-xl bg-amber-400 px-4 py-3 text-sm font-black text-slate-900">Pause</button>
                : <button onClick={() => setClock((c) => clockStart(c, Date.now()))} className="rounded-xl bg-emerald-500 px-4 py-3 text-sm font-black text-white">{clock.accumulatedMs ? "Resume" : "Start"}</button>}
              <button onClick={() => setClock((c) => clockNextPeriod(c, Date.now()))} className="rounded-xl bg-white/15 px-4 py-3 text-sm font-bold">End period</button>
            </div>
          </div>
          <button onClick={async () => { const v = (await askText("Set the minute of play (1 or more):", String(clockMinute(clock, Date.now())))); const n = Number(v); if (v && Number.isFinite(n) && n >= 1) setClock((c) => clockSetMinute(c, n, Date.now())); }} className="mt-2 text-xs font-semibold text-slate-300 underline">Fix the clock</button>
            <button onClick={() => setLate(true)} className="mt-1 block text-xs font-semibold text-slate-300 underline">Game already played? Enter events afterwards</button>
          </>
        )}
      </section>

      {/* What the AI thinks happened: nothing counts until the scorer confirms it */}
      {suggestions && (
      <SuggestionStrip
          base={base}
          teamName={teamName}
          playerName={(id) => { const p = [...(ctx?.homeRoster ?? []), ...(ctx?.awayRoster ?? [])].find((x) => x.memberId === id); return p ? `${p.jerseyNumber != null ? `#${p.jerseyNumber} ` : ""}${p.displayName}` : "Player"; }}
          fallback={() => ({ minute: clockMinute(clock, Date.now()), period: clock.period })}
          onChanged={loadServer}
        />
      )}

      {offline && <p role="status" className="rounded-xl bg-slate-800 p-3 text-sm font-bold text-white">No signal. Keep scoring: everything is kept on this phone and sent when you are back online.</p>}

      {/* Waiting to send */}
      {queue.length > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">{queue.length} change{queue.length === 1 ? "" : "s"} waiting to send. They are safe on this phone and will go when there is signal.</p>}

      {waiting.length > 0 && (
        <section className="rounded-2xl border-2 border-violet-200 bg-violet-50 p-3">
          <h2 className="text-xs font-black uppercase tracking-wide text-violet-800">Bonus attempts waiting</h2>
          <ul className="mt-2 space-y-2">
            {waiting.map((g) => (
              <li key={g.eventId} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-bold text-slate-900">{nameOf(g.memberId ?? "")} <span className="font-semibold text-slate-600">({teamName(g.teamId)})</span></span>
                <button onClick={() => setDraft({ step: "bonus", teamId: g.teamId, scorerId: g.memberId ?? "", forEventId: g.eventId ?? "" })} className="shrink-0 rounded-lg bg-violet-600 px-3 py-2 text-xs font-black text-white">Take attempt</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {renderExtra?.({ ctx, events, score, reload: loadServer })}

      {/* Buttons */}
      <section className="grid grid-cols-2 gap-3">
        {BUTTONS.map((b) => (
          <button key={b.kind} onClick={() => setDraft(b.kind === "penalty_corner" ? { step: "team", kind: b.kind } : { step: "team", kind: b.kind })} className={`rounded-2xl px-3 py-5 text-base font-black shadow-sm active:scale-95 ${b.tone} ${b.kind === "goal" ? "col-span-2 py-7 text-2xl" : ""}`}>
            {QUICK_LABEL[b.kind]}
          </button>
        ))}
      </section>

      {/* Recent events with undo */}
      <section className="rounded-2xl border-2 border-slate-100 bg-white p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-black uppercase tracking-wide text-slate-500">Recorded{showAll ? " (all)" : ""}</h2>
          {events.length > 8 && <button onClick={() => setShowAll((v) => !v)} className="text-xs font-bold text-blue-700 underline">{showAll ? "Show latest only" : `Show all ${events.length} to check`}</button>}
        </div>
        {recent.length === 0 && <p className="text-sm text-slate-500">Nothing yet.</p>}
        <ul className="divide-y divide-slate-100">
          {recent.map((e) => (
            <li key={e.eventId} className={`flex items-center justify-between gap-2 py-2 text-sm ${e.kind === "bonus_goal" ? "-mx-2 rounded-lg bg-violet-100 px-2" : e.kind === "bonus_miss" ? "text-slate-500" : ""}`}>
              <span className="min-w-0">
                <span className={`font-bold ${e.kind === "bonus_goal" ? "text-violet-800" : "text-slate-900"}`}>{e.minute != null ? `${e.minute}' ` : ""}{e.kind === "penalty_corner" ? `Penalty corner${e.outcome ? ` (${e.outcome.replace(/_/g, " ")})` : ""}` : `${KIND_LABEL[e.kind] ?? e.kind}${e.origin === "penalty_corner" && !isBonus(e.kind) ? " (from corner)" : ""}${e.durationMinutes ? ` (${e.durationMinutes} min)` : ""}`}</span>
                <span className="block truncate text-slate-600">{teamName(e.teamId)}{e.memberId && !isTeamEvent(e.kind) ? ` · ${nameOf(e.memberId)}` : ""}{e.assistMemberId ? ` (assist ${nameOf(e.assistMemberId)})` : ""}{e.reason ? ` · ${e.reason}` : ""}</span>
              </span>
              <button onClick={() => updateQueue((q) => enqueueUndo(q, e.eventId))} className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700"><Undo2 className="h-3 w-3" /> Undo</button>
            </li>
          ))}
        </ul>
      </section>

      {/* Choosing sheet */}
      {draft && createPortal(
        // Drawn on the page itself (not inside the admin layout) and above the admin header (z-1000) and footer.
        <div className="fixed inset-0 z-[1100] flex items-end bg-black/50 sm:items-center sm:justify-center" onClick={() => setDraft(null)}>
          <div className="max-h-[85dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            {draft.step === "team" && (
              <>
                <h3 className="mb-3 text-lg font-black">{draft.kind === "gk_save" ? "Save: which team's goalkeeper?" : `${QUICK_LABEL[draft.kind]}: which team?`}</h3>
                <div className="grid grid-cols-2 gap-3">
                  {[ctx.homeTeamId, ctx.awayTeamId].map((id) => (
                    <button key={id} onClick={() => (draft.kind === "penalty_corner" ? setDraft({ step: "outcome", teamId: id }) : draft.kind === "long_corner" ? record([{ kind: "long_corner", teamId: id, memberId: "" }]) : setDraft({ step: "player", kind: draft.kind, teamId: id }))} className="rounded-2xl bg-slate-900 px-3 py-6 text-base font-black text-white">{teamName(id)}</button>
                  ))}
                </div>
              </>
            )}
            {draft.step === "outcome" && (
              <>
                <h3 className="mb-3 text-lg font-black">Penalty corner for {teamName(draft.teamId)}: how did it end?</h3>
                <div className="grid grid-cols-2 gap-3">
                  {OUTCOMES.map((o) => (
                    <button key={o.value} onClick={() => o.value === "goal" ? setDraft({ step: "player", kind: "goal", teamId: draft.teamId, viaCorner: true }) : record([{ kind: "penalty_corner", teamId: draft.teamId, memberId: "", outcome: o.value }])} className="rounded-2xl bg-sky-600 px-3 py-5 text-base font-black text-white">{o.label}</button>
                  ))}
                </div>
              </>
            )}
            {draft.step === "player" && (
              <>
                <h3 className="mb-3 text-lg font-black">{draft.kind === "goal" ? "Who scored?" : draft.kind === "gk_save" ? "Who made the save?" : draft.kind === "circle_entry" ? "Who entered the circle?" : `${QUICK_LABEL[draft.kind]}: which player?`} <span className="text-sm font-semibold text-slate-500">{teamName(draft.teamId)}</span></h3>
                <PlayerGrid list={players(draft.teamId)} keepersFirst={draft.kind === "gk_save"} noLineup={noLineup(draft.teamId)} onPick={(p) => tapPlayer(draft, p)} />
              </>
            )}
            {draft.step === "card" && (
              <CardDetails
                kind={draft.kind}
                who={nameOf(draft.memberId)}
                onSave={(mins, reason) => record([{ kind: draft.kind, teamId: draft.teamId, memberId: draft.memberId, durationMinutes: mins, reason }])}
              />
            )}
            {draft.step === "strokeOrigin" && (
              <>
                <h3 className="mb-3 text-lg font-black">Penalty stroke: where did it come from?</h3>
                <div className="grid grid-cols-1 gap-3">
                  <button onClick={() => record([{ kind: "penalty_stroke_goal", teamId: draft.teamId, memberId: draft.memberId, origin: "field", eventId: newEventId() }])} className="rounded-2xl bg-emerald-700 px-3 py-5 text-base font-black text-white">Awarded from open play</button>
                  <button onClick={() => record([{ kind: "penalty_stroke_goal", teamId: draft.teamId, memberId: draft.memberId, origin: "penalty_corner" }])} className="rounded-2xl bg-sky-700 px-3 py-5 text-base font-black text-white">Came from a penalty corner</button>
                </div>
                <p className="mt-2 text-xs text-slate-500">Only a stroke from open play earns the bonus attempt.</p>
              </>
            )}
            {draft.step === "bonus" && <BonusAttempt scorer={nameOf(draft.scorerId)} keepers={keepersOf(draft.teamId)} onTake={(scored, keeperId) => takeBonus(draft, scored, keeperId)} />}
            {draft.step === "assist" && (
              <>
                <h3 className="mb-3 text-lg font-black">Assist?</h3>
                <button onClick={() => finishGoal(draft, null)} className="mb-3 w-full rounded-2xl bg-slate-200 px-3 py-4 text-base font-black text-slate-800">No assist</button>
                <PlayerGrid list={players(draft.teamId).filter((p) => p.memberId !== draft.scorerId)} noLineup={noLineup(draft.teamId)} onPick={(p) => finishGoal(draft, p.memberId)} />
              </>
            )}
            {draft.step === "when" && (
              <>
                <h3 className="mb-3 text-lg font-black">When did it happen?</h3>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Period</p>
                <div className="mb-4 grid grid-cols-4 gap-2">
                  {[1, 2, 3, 4].map((n) => (
                    <button key={n} onClick={() => setDraft({ ...draft, period: n })} className={`rounded-xl border-2 py-3 text-base font-black ${draft.period === n ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-700"}`}>{n}</button>
                  ))}
                </div>
                <label className="mb-4 block text-sm font-semibold text-slate-700">Minute of the game (leave blank if you do not know)
                  <input type="number" inputMode="numeric" min={1} max={150} value={draft.minute} onChange={(e) => setDraft({ ...draft, minute: e.target.value })} className="mt-1 w-full rounded-xl border-2 border-slate-300 px-3 py-3 text-lg font-bold" autoFocus />
                </label>
                <button
                  disabled={draft.minute !== "" && !(Number(draft.minute) >= 1 && Number(draft.minute) <= 150)}
                  onClick={() => { lastWhen.current = { period: draft.period }; queueEvents(draft.events, draft.period, draft.minute === "" ? null : Math.round(Number(draft.minute))); }}
                  className="w-full rounded-2xl bg-emerald-600 px-3 py-4 text-base font-black text-white disabled:opacity-40"
                >Save</button>
              </>
            )}
            <button onClick={() => setDraft(null)} className="mt-4 w-full rounded-2xl border-2 border-slate-200 px-3 py-3 text-sm font-bold text-slate-600">Cancel</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

function BonusAttempt({ scorer, keepers, onTake }: { scorer: string; keepers: Player[]; onTake: (scored: boolean, keeperId: string | null) => void }) {
  const [keeper, setKeeper] = useState<string | null>(keepers.length === 1 ? keepers[0].memberId : null);
  return (
    <>
      <h3 className="mb-1 text-lg font-black text-violet-800">Bonus attempt</h3>
      <p className="mb-3 text-sm font-semibold text-slate-600">{scorer} against the opposing goalkeeper. One attempt. If it scores, the team gets an extra goal.</p>
      {keepers.length === 1 && <p className="mb-3 rounded-xl bg-violet-50 p-2 text-sm font-bold text-violet-900">Goalkeeper on the field: {keepers[0].displayName}</p>}
      {keepers.length > 1 && (
        <>
          <p className="mb-1 text-xs font-black uppercase tracking-wide text-slate-500">Goalkeeper faced</p>
          <div className="mb-3 grid grid-cols-2 gap-2">
            {keepers.map((k) => <button key={k.memberId} onClick={() => setKeeper(k.memberId)} className={`rounded-xl border-2 px-3 py-3 text-left text-sm font-bold ${keeper === k.memberId ? "border-violet-700 bg-violet-700 text-white" : "border-slate-200 text-slate-800"}`}>{k.displayName}</button>)}
          </div>
        </>
      )}
      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => onTake(true, keeper)} className="rounded-2xl bg-violet-700 px-3 py-6 text-base font-black text-white">Scored: bonus goal</button>
        <button onClick={() => onTake(false, keeper)} className="rounded-2xl bg-slate-700 px-3 py-6 text-base font-black text-white">Missed or saved</button>
      </div>
    </>
  );
}

function PlayerGrid({ list, onPick, keepersFirst, noLineup }: { list: Player[]; onPick: (p: Player) => void; keepersFirst?: boolean; noLineup?: boolean }) {
  if (!list.length) return <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">No players are listed for this team yet. Ask the team manager to set the match line-up.</p>;
  const sorted = [...list].sort((a, b) => (a.jerseyNumber ?? 999) - (b.jerseyNumber ?? 999));
  const keepers = keepersFirst ? sorted.filter((p) => p.isGoalkeeper) : [];
  const rest = keepersFirst ? sorted.filter((p) => !p.isGoalkeeper) : sorted;
  const button = (p: Player, big = false) => (
    <button key={p.memberId} onClick={() => onPick(p)} className={`flex items-center gap-2 rounded-xl border-2 px-3 text-left font-bold text-slate-900 active:bg-slate-100 ${big ? "border-slate-900 bg-slate-50 py-4 text-base" : "border-slate-200 py-3 text-sm"}`}>
      <span className="w-8 shrink-0 text-center text-lg font-black text-slate-500">{p.jerseyNumber ?? "–"}</span>
      <span className="min-w-0 truncate">{p.displayName}</span>
    </button>
  );
  return (
    <>
      {noLineup && <p className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">No match line-up has been recorded, so the whole team roster is shown. Once the line-up is set, only players who played will appear.</p>}
      {keepers.length > 0 && (
        <>
          <p className="mb-1 text-xs font-black uppercase tracking-wide text-slate-500">Goalkeeper</p>
          <div className="mb-3 grid grid-cols-1 gap-2">{keepers.map((p) => button(p, true))}</div>
          {rest.length > 0 && <p className="mb-1 text-xs font-black uppercase tracking-wide text-slate-500">Someone else</p>}
        </>
      )}
      <div className="grid grid-cols-2 gap-2">{rest.map((p) => button(p))}</div>
    </>
  );
}

function CardDetails({ kind, who, onSave }: { kind: "green_card" | "yellow_card" | "red_card"; who: string; onSave: (mins: number | null, reason: string) => void }) {
  const timed = hasDuration(kind);
  const opts = timed ? CARD_DURATIONS[kind as "green_card" | "yellow_card"] : null;
  const [mins, setMins] = useState<number | null>(opts ? opts.default : null);
  const [other, setOther] = useState("");
  const [reason, setReason] = useState("");
  const otherOk = other !== "" && Number(other) >= 1 && Number(other) <= 60;
  const chosen = otherOk ? Math.round(Number(other)) : mins;
  const canSave = reason.trim().length >= 2;
  return (
    <>
      <h3 className="mb-1 text-lg font-black">{QUICK_LABEL[kind]}</h3>
      <p className="mb-3 text-sm font-semibold text-slate-600">{who}</p>
      {opts && (
        <>
          <p className="mb-1 text-xs font-black uppercase tracking-wide text-slate-500">Minutes off</p>
          <div className="grid grid-cols-4 gap-2">
            {opts.options.map((n) => (
              <button key={n} onClick={() => { setMins(n); setOther(""); }} className={`rounded-xl border-2 py-3 text-base font-black ${!otherOk && mins === n ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-800"}`}>{n}</button>
            ))}
          </div>
          <input type="number" inputMode="numeric" min={1} max={60} value={other} onChange={(e) => setOther(e.target.value)} placeholder="Other minutes" className="mt-2 w-full rounded-xl border-2 border-slate-300 px-3 py-3 text-base font-bold" />
        </>
      )}
      <label className="mt-4 block text-xs font-black uppercase tracking-wide text-slate-500">Reason (required)
        <input
          list={CARD_REASON_SUGGESTIONS.length ? "card-reasons" : undefined}
          value={reason}
          maxLength={200}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. dangerous tackle"
          className="mt-1 w-full rounded-xl border-2 border-slate-300 px-3 py-3 text-base font-bold normal-case tracking-normal text-slate-900"
        />
      </label>
      {CARD_REASON_SUGGESTIONS.length > 0 && <datalist id="card-reasons">{CARD_REASON_SUGGESTIONS.map((r) => <option key={r} value={r} />)}</datalist>}
      <button disabled={!canSave} onClick={() => onSave(chosen, reason.trim())} className="mt-4 w-full rounded-2xl bg-emerald-600 px-3 py-4 text-base font-black text-white disabled:opacity-40">Save card</button>
    </>
  );
}
