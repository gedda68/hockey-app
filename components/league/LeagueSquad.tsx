"use client";

// Pick 11 players inside a salary cap. Players are adults who chose to take part; they score from real games.

import { useCallback, useEffect, useMemo, useState } from "react";

interface Player { memberId: string; name: string; team: string; price: number; points: number; games: number; goalkeeper: boolean }
interface View { enabled: boolean; cap: number; size: number; pool: Player[]; mine: { playerIds: string[]; cost: number; points: number } | null }

export default function LeagueSquad({ leagueId, signedIn, onSaved }: { leagueId: string; signedIn: boolean; onSaved: () => void }) {
  const base = `/api/league/leagues/${encodeURIComponent(leagueId)}/squad`;
  const [v, setV] = useState<View | null>(null);
  const [pick, setPick] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(base, { cache: "no-store" }).catch(() => null);
    const d: View | null = r && r.ok ? await r.json().catch(() => null) : null;
    setV(d); if (d?.mine) setPick(d.mine.playerIds);
  }, [base]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const byId = useMemo(() => new Map((v?.pool ?? []).map((p) => [p.memberId, p])), [v]);
  const cost = pick.reduce((n, id) => n + (byId.get(id)?.price ?? 0), 0);
  const shown = useMemo(() => (v?.pool ?? []).filter((p) => !q.trim() || `${p.name} ${p.team}`.toLowerCase().includes(q.trim().toLowerCase())), [v, q]);
  if (!v || !v.enabled) return null;

  const toggle = (id: string) => { setMsg(""); setPick((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= v.size ? cur : [...cur, id])); };
  const save = async () => {
    setBusy(true); setMsg("");
    const r = await fetch(base, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ playerIds: pick }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg(d.error || "Couldn't save your squad."); return; }
    setMsg("Squad saved. Each round counts the squad you had when its first game started."); await load(); onSaved();
  };
  const over = cost > v.cap;

  return (
    <section aria-label="Squad game" className="space-y-4 rounded-2xl border-2 border-slate-100 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Pick your squad</h2>
        {v.mine && <p className="text-sm font-black text-emerald-700">Your squad has scored {v.mine.points} points</p>}
      </div>
      <p className="text-sm font-semibold text-slate-600">Choose {v.size} players within the cap. They score 2 for a field goal, 1 for a corner, stroke or shootout goal, 3-2-1 for best on ground, a bonus for a keeper&apos;s clean sheet, and lose 1, 2 and 5 for green, yellow and red cards. These are adults who chose to take part.</p>
      <p role="status" className={`text-sm font-black ${over ? "text-red-700" : "text-slate-800"}`}>{pick.length} of {v.size} picked · cost {cost} of {v.cap}{over ? " (over the cap)" : ""}</p>
      <input aria-label="Search players" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or team" className="w-full rounded-xl border-2 border-slate-200 px-3 py-2 text-sm" />
      {v.pool.length === 0 ? <p className="text-sm font-semibold text-slate-600">No players are available yet. Players appear once they switch this on in their privacy settings.</p> : (
        <ul className="grid max-h-96 gap-2 overflow-y-auto sm:grid-cols-2">
          {shown.map((p) => {
            const on = pick.includes(p.memberId);
            return (
              <li key={p.memberId}>
                <button type="button" aria-pressed={on} onClick={() => toggle(p.memberId)} className={`flex w-full items-center justify-between gap-3 rounded-xl border-2 px-3 py-2 text-left text-sm ${on ? "border-emerald-600 bg-emerald-50" : "border-slate-200"}`}>
                  <span className="min-w-0"><span className="block truncate font-black text-slate-800">{p.name}{p.goalkeeper ? " (GK)" : ""}</span><span className="block truncate text-xs font-semibold text-slate-500">{p.team} · {p.points} pts in {p.games} game{p.games === 1 ? "" : "s"}</span></span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-black text-slate-700">{p.price}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {signedIn ? (
        <button type="button" disabled={busy || pick.length !== v.size || over} onClick={save} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-5 py-2.5 text-sm font-black text-white disabled:opacity-40">{v.mine ? "Save changes" : "Save squad"}</button>
      ) : <p className="text-sm font-semibold text-slate-600">Sign in to save a squad.</p>}
      {msg && <p role="status" className="text-sm font-bold text-slate-700">{msg}</p>}
    </section>
  );
}
