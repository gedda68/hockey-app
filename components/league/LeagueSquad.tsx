"use client";

// Pick 11 players inside a salary cap. Players are adults who chose to take part; they score from real games.

import { useCallback, useEffect, useMemo, useState } from "react";

type Position = "goalkeeper" | "defender" | "midfielder" | "forward";
const MAX_PER_CLUB = 4;
const SHAPE: [Position, string, number][] = [["goalkeeper", "Goalkeeper", 1], ["defender", "Defenders", 3], ["midfielder", "Midfielders", 4], ["forward", "Strikers", 3]];
interface Player { memberId: string; name: string; team: string; price: number; points: number; games: number; position: Position | null; club: string }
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

  const toggle = (id: string) => {
    setMsg("");
    setPick((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      const p = byId.get(id);
      if (!p || cur.length >= v.size) return cur;
      if (p.club && cur.filter((x) => byId.get(x)?.club === p.club).length >= MAX_PER_CLUB) { setMsg(`At most ${MAX_PER_CLUB} players from one club.`); return cur; }
      if (p.position) {
        const spot = SHAPE.find(([pos]) => pos === p.position)!;
        if (cur.filter((x) => byId.get(x)?.position === p.position).length >= spot[2]) { setMsg(`You already have your ${spot[2]} ${spot[1].toLowerCase()}.`); return cur; }
      }
      return [...cur, id];
    });
  };
  const save = async () => {
    setBusy(true); setMsg("");
    const r = await fetch(base, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ playerIds: pick }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg(d.error || "Couldn't save your squad."); return; }
    setMsg("Squad saved. Each round counts the squad you had when its first game started."); await load(); onSaved();
  };
  const over = cost > v.cap;
  const have = (pos: Position) => pick.filter((id) => byId.get(id)?.position === pos).length;
  const flex = pick.filter((id) => !byId.get(id)?.position).length;
  const shapeOk = SHAPE.every(([pos, , n]) => have(pos) <= n) && SHAPE.reduce((n, [pos, , want]) => n + want - have(pos), 0) === flex;

  return (
    <section aria-label="Squad game" className="space-y-4 rounded-2xl border-2 border-slate-100 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Pick your squad</h2>
        {v.mine && <p className="text-sm font-black text-emerald-700">Your squad has scored {v.mine.points} points</p>}
      </div>
      <p className="text-sm font-semibold text-slate-600">Choose {v.size} players within the cap: 1 goalkeeper, 3 defenders, 4 midfielders and 3 strikers, and no more than 4 players from one club. Players with no recorded position are in the pool too and fill whichever line you are short in. They score 2 for a field goal, 1 for a corner, stroke or shootout goal, 3-2-1 for best on ground, a bonus for a keeper&apos;s clean sheet, and lose 1, 2 and 5 for green, yellow and red cards. These are adults who chose to take part.</p>
      <p role="status" className={`text-sm font-black ${over ? "text-red-700" : "text-slate-800"}`}>{pick.length} of {v.size} picked · cost {cost} of {v.cap}{over ? " (over the cap)" : ""}</p>
      <ul aria-label="Squad shape" className="flex flex-wrap gap-2">
        {SHAPE.map(([pos, label, n]) => <li key={pos} className={`rounded-full px-3 py-1 text-xs font-black ${have(pos) === n ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{label} {have(pos)}/{n}</li>)}
        {flex > 0 && <li className="rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-800">Any position {flex}</li>}
      </ul>
      <input aria-label="Search players" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or team" className="w-full rounded-xl border-2 border-slate-200 px-3 py-2 text-sm" />
      {v.pool.length === 0 ? <p className="text-sm font-semibold text-slate-600">No players are available yet. Players appear once they switch this on in their privacy settings.</p> : (
        <ul className="grid max-h-96 gap-2 overflow-y-auto sm:grid-cols-2">
          {shown.map((p) => {
            const on = pick.includes(p.memberId);
            return (
              <li key={p.memberId}>
                <button type="button" aria-pressed={on} onClick={() => toggle(p.memberId)} className={`flex w-full items-center justify-between gap-3 rounded-xl border-2 px-3 py-2 text-left text-sm ${on ? "border-emerald-600 bg-emerald-50" : "border-slate-200"}`}>
                  <span className="min-w-0"><span className="block truncate font-black text-slate-800">{p.name}</span><span className="block truncate text-xs font-semibold text-slate-500">{p.position ? SHAPE.find(([k]) => k === p.position)?.[1].replace(/s$/, "") : "Any position"} · {p.team} · {p.points} pts in {p.games} game{p.games === 1 ? "" : "s"}</span></span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-black text-slate-700">{p.price}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {signedIn ? (
        <button type="button" disabled={busy || pick.length !== v.size || over || !shapeOk} onClick={save} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-5 py-2.5 text-sm font-black text-white disabled:opacity-40">{v.mine ? "Save changes" : "Save squad"}</button>
      ) : <p className="text-sm font-semibold text-slate-600">Sign in to save a squad.</p>}
      {msg && <p role="status" className="text-sm font-bold text-slate-700">{msg}</p>}
    </section>
  );
}
