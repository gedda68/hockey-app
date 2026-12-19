"use client";

// One league: join it, tip each game, and see your points. Tips close at the start of each game.

import { askConfirm } from "@/lib/ui/dialogs";
import Link from "next/link";
import LeagueBoards from "@/components/league/LeagueBoards";
import LeagueSquad from "@/components/league/LeagueSquad";
import { use, useCallback, useEffect, useMemo, useState } from "react";

type Pick = "home" | "draw" | "away";
interface Tip { pick: Pick; homeScore: number | null; awayScore: number | null; points: number | null }
interface Fx { fixtureId: string; round: number | null; startsAt: string | null; venue: string; home: string; away: string; locked: boolean; final: { homeScore: number; awayScore: number } | null; tip: Tip | null }
interface View { league: { leagueId: string; name: string; rules: { pointsWinner: number; pointsExactScore: number }; sponsors?: { name: string; logoUrl?: string; url?: string }[] }; joined: boolean; signedIn: boolean; fixtures: Fx[]; mine: { points: number; correct: number; tipped: number; scored: number } | null }
interface Draft { pick: Pick; home: string; away: string }

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "Time to be confirmed");
const inputCls = "w-14 rounded-lg border-2 border-slate-200 px-2 py-1 text-center text-sm font-bold";

export default function LeaguePageOne({ params }: { params: Promise<{ leagueId: string }> }) {
  const { leagueId } = use(params);
  const url = `/api/league/leagues/${encodeURIComponent(leagueId)}`;
  const [v, setV] = useState<View | null>(null);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await fetch(url, { cache: "no-store" }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) { setError(d.error || "Couldn't open this league."); return; }
    setV(d as View);
  }, [url]);
  useEffect(() => { void load(); }, [load]);

  const rounds = useMemo(() => {
    const m = new Map<string, Fx[]>();
    for (const f of v?.fixtures ?? []) { const k = f.round != null ? `Round ${f.round}` : "Games"; m.set(k, [...(m.get(k) ?? []), f]); }
    return [...m.entries()];
  }, [v]);

  const draftOf = (f: Fx): Draft => drafts[f.fixtureId] ?? { pick: f.tip?.pick as Pick, home: f.tip?.homeScore != null ? String(f.tip.homeScore) : "", away: f.tip?.awayScore != null ? String(f.tip.awayScore) : "" };
  const setDraft = (f: Fx, patch: Partial<Draft>) => setDrafts((p) => ({ ...p, [f.fixtureId]: { ...draftOf(f), ...patch } }));

  const join = async () => { await fetch(`${url}/join`, { method: "POST" }); await load(); };
  const leave = async () => { if (!(await askConfirm("Leave this league? Your tips in it will be removed."))) return; await fetch(`${url}/join`, { method: "DELETE" }); setDrafts({}); await load(); };

  const save = async () => {
    const tips = Object.entries(drafts).filter(([, d]) => d.pick).map(([fixtureId, d]) => ({ fixtureId, pick: d.pick, homeScore: d.home === "" ? null : d.home, awayScore: d.away === "" ? null : d.away }));
    if (!tips.length) return;
    setBusy(true); setMsg("");
    try {
      const r = await fetch(`${url}/tips`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tips }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't save your tips");
      const rej = (d.rejected ?? []) as { error: string }[];
      setMsg(`${d.saved.length} tip${d.saved.length === 1 ? "" : "s"} saved${rej.length ? `. ${rej.length} couldn't be saved: ${rej[0].error}` : "."}`);
      setDrafts({}); await load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Couldn't save your tips"); } finally { setBusy(false); }
  };

  if (error) return <main className="mx-auto max-w-3xl px-4 py-10"><p className="rounded-xl bg-red-50 p-4 text-sm font-bold text-red-800">{error}</p><Link href="/league" className="mt-4 inline-block text-sm font-black underline">All leagues</Link></main>;
  if (!v) return <main className="mx-auto max-w-3xl px-4 py-10"><p className="text-sm font-semibold text-slate-500">Opening league…</p></main>;
  const pending = Object.keys(drafts).length;

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <Link href="/league" className="text-sm font-black underline">All leagues</Link>
      <header className="space-y-2">
        <h1 className="text-3xl font-black text-[var(--brand-ink,#06054e)]">{v.league.name}</h1>
        <p className="text-sm font-semibold text-slate-600">Tip the winner of each game: {v.league.rules.pointsWinner} points, plus {v.league.rules.pointsExactScore} for the exact score. Tips close when the game starts.</p>
      </header>

      {(v.league.sponsors ?? []).length > 0 && (
        <ul aria-label="League sponsors" className="flex flex-wrap items-center gap-3 rounded-2xl bg-slate-50 p-3">
          <li className="text-xs font-black uppercase text-slate-500">Supported by</li>
          {(v.league.sponsors ?? []).map((sp) => {
            const inner = sp.logoUrl
              // eslint-disable-next-line @next/next/no-img-element -- sponsor logo URL
              ? <img src={sp.logoUrl} alt={sp.name} className="h-8 w-auto max-w-[8rem] object-contain" />
              : <span className="text-sm font-black text-slate-700">{sp.name}</span>;
            return <li key={sp.name}>{sp.url ? <a href={sp.url} target="_blank" rel="noopener noreferrer sponsored" title={sp.name}>{inner}</a> : inner}</li>;
          })}
        </ul>
      )}

      {!v.signedIn ? (
        <p className="rounded-2xl bg-slate-50 p-5 text-sm font-semibold text-slate-700"><Link href="/league/login" className="font-black underline">Sign in</Link> or <Link href="/league/join" className="font-black underline">join free</Link> to tip.</p>
      ) : !v.joined ? (
        <button type="button" onClick={join} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-6 py-3 text-sm font-black text-white">Join this league</button>
      ) : (
        <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-emerald-50 p-4">
          <p className="text-sm font-black text-emerald-900">{v.mine?.points ?? 0} points · {v.mine?.correct ?? 0} of {v.mine?.scored ?? 0} correct · {v.mine?.tipped ?? 0} tipped</p>
          <button type="button" onClick={leave} className="ml-auto text-xs font-black text-slate-500 underline">Leave league</button>
        </div>
      )}

      <LeagueSquad leagueId={leagueId} signedIn={v.signedIn} onSaved={load} />

      <LeagueBoards leagueId={leagueId} joined={v.joined} signedIn={v.signedIn} onJoined={load} />

      {rounds.length === 0 ? <p className="rounded-2xl bg-slate-50 p-5 text-sm font-semibold text-slate-600">No games are published yet.</p> : rounds.map(([name, games]) => (
        <section key={name} aria-label={name} className="space-y-2">
          <h2 className="text-sm font-black uppercase text-slate-500">{name}</h2>
          <ul className="space-y-2">
            {games.map((f) => {
              const d = draftOf(f);
              const canTip = v.joined && !f.locked;
              return (
                <li key={f.fixtureId} className="space-y-2 rounded-2xl border-2 border-slate-100 bg-white p-4">
                  <p className="font-black text-slate-800">{f.home} <span className="text-slate-400">v</span> {f.away}</p>
                  <p className="text-xs font-semibold text-slate-500">{when(f.startsAt)}{f.venue ? ` · ${f.venue}` : ""}</p>
                  {f.final && <p className="text-sm font-black text-slate-700">Final: {f.home} {f.final.homeScore}, {f.away} {f.final.awayScore}</p>}
                  {v.joined && (
                    <div className="flex flex-wrap items-center gap-2">
                      {(["home", "draw", "away"] as Pick[]).map((p) => (
                        <button key={p} type="button" disabled={!canTip} aria-pressed={d.pick === p} onClick={() => setDraft(f, { pick: p })}
                          className={`rounded-xl border-2 px-3 py-2 text-sm font-black disabled:opacity-60 ${d.pick === p ? "border-[var(--brand-frame,#06054e)] bg-[var(--brand-frame,#06054e)] text-white" : "border-slate-200 text-slate-700"}`}>
                          {p === "home" ? f.home : p === "away" ? f.away : "Draw"}
                        </button>
                      ))}
                      {canTip && d.pick && (
                        <span className="flex items-center gap-1 text-xs font-semibold text-slate-500">
                          Score (optional)
                          <input aria-label={`${f.home} score`} className={inputCls} inputMode="numeric" value={d.home} onChange={(e) => setDraft(f, { home: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
                          –
                          <input aria-label={`${f.away} score`} className={inputCls} inputMode="numeric" value={d.away} onChange={(e) => setDraft(f, { away: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
                        </span>
                      )}
                      {f.locked && !f.tip && <span className="text-xs font-bold text-slate-500">Tips closed</span>}
                      {f.tip?.points != null && <span className={`ml-auto rounded-full px-3 py-1 text-xs font-black ${f.tip.points > 0 ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{f.tip.points} {f.tip.points === 1 ? "point" : "points"}</span>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {v.joined && (
        <div className="sticky bottom-3 flex items-center gap-3 rounded-2xl bg-white p-3 shadow-lg">
          <button type="button" disabled={busy || pending === 0} onClick={save} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-6 py-3 text-sm font-black text-white disabled:opacity-40">{busy ? "Saving…" : pending ? `Save ${pending} tip${pending === 1 ? "" : "s"}` : "Save tips"}</button>
          {msg && <p role="status" className="text-sm font-bold text-slate-700">{msg}</p>}
        </div>
      )}
    </main>
  );
}
