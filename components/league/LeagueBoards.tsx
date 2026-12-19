"use client";

// Leaderboard for a fantasy league, plus private groups (friends, family, a club) you join with an invite code.
// Only nicknames and points are ever shown.

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";

interface Row { rank: number; nickname: string; points: number; correct: number; exact: number; tipped: number; fanId: string }
interface Board { rows: Row[]; total: number; me: Row | null }
interface Group { groupId: string; name: string; members: number; mine: boolean; code?: string }

const btn = "rounded-xl px-4 py-2 text-sm font-black";

export default function LeagueBoards({ leagueId, joined, signedIn, onJoined }: { leagueId: string; joined: boolean; signedIn: boolean; onJoined: () => void }) {
  const base = `/api/league/leagues/${encodeURIComponent(leagueId)}`;
  const [groups, setGroups] = useState<Group[]>([]);
  const [tab, setTab] = useState<string>("");
  const [board, setBoard] = useState<Board | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [kind, setKind] = useState<"tips" | "squad">("tips");
  const [reporting, setReporting] = useState<string | null>(null);

  const loadGroups = useCallback(async () => {
    if (!signedIn) return;
    const r = await fetch(`${base}/groups`, { cache: "no-store" }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setGroups(Array.isArray(d.groups) ? d.groups : []);
  }, [base, signedIn]);

  useEffect(() => { void (async () => { await loadGroups(); })(); }, [loadGroups, joined]);
  useEffect(() => {
    let live = true;
    void (async () => {
      const r = await fetch(kind === "squad" ? `${base}/squad-board` : `${base}/board${tab ? `?group=${encodeURIComponent(tab)}` : ""}`, { cache: "no-store" }).catch(() => null);
      const d = r && r.ok ? await r.json().catch(() => null) : null;
      if (live) setBoard(d);
    })();
    return () => { live = false; };
  }, [base, tab, joined, groups.length, kind]);

  const create = async () => {
    setMsg("");
    const r = await fetch(`${base}/groups`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(d.error || "Couldn't make the group."); return; }
    setName(""); setMsg(`Group made. Share the code ${d.group.code} with your friends.`); onJoined(); await loadGroups(); setTab(d.group.groupId);
  };
  const joinWithCode = async () => {
    setMsg("");
    const r = await fetch("/api/league/groups/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(d.error || "Couldn't join that group."); return; }
    setCode(""); setMsg(`You're in ${d.group.name}.`); onJoined();
    if (d.group.leagueId === leagueId) { await loadGroups(); setTab(d.group.groupId); } else setMsg(`You're in ${d.group.name}, which plays in a different league. Find it in All leagues.`);
  };
  const leave = async (g: Group) => {
    if (!(await askConfirm(g.mine ? `Close ${g.name}? It will be removed for everyone in it.` : `Leave ${g.name}?`))) return;
    await fetch(`/api/league/groups/${encodeURIComponent(g.groupId)}`, { method: "DELETE" });
    setTab(""); await loadGroups();
  };

  const report = async (nickname: string, reason: string) => {
    const r = await fetch(`${base}/report`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nickname, reason }) });
    const d = await r.json().catch(() => ({}));
    setReporting(null); setMsg(r.ok ? d.message || "Thanks for letting us know." : d.error || "Couldn't send the report.");
  };

  const current = groups.find((g) => g.groupId === tab);
  return (
    <section aria-label="Leaderboard" className="space-y-4 rounded-2xl border-2 border-slate-100 bg-white p-5">
      <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Leaderboard</h2>
      <div role="tablist" aria-label="Game" className="flex gap-2">
        {([["tips", "Tipping"], ["squad", "Squad game"]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => { setKind(k); setTab(""); }} className={`${btn} border-2 ${kind === k ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 text-slate-700"}`}>{label}</button>
        ))}
      </div>
      <div role="tablist" aria-label="Boards" hidden={kind === "squad"} className="flex flex-wrap gap-2">
        {[{ groupId: "", name: "Everyone" } as Group, ...groups].map((g) => (
          <button key={g.groupId || "all"} type="button" role="tab" aria-selected={tab === g.groupId} onClick={() => setTab(g.groupId)}
            className={`${btn} border-2 ${tab === g.groupId ? "border-[var(--brand-frame,#06054e)] bg-[var(--brand-frame,#06054e)] text-white" : "border-slate-200 text-slate-700"}`}>{g.name}</button>
        ))}
      </div>

      {current?.code && <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">Invite code: <span className="font-mono text-base font-black tracking-widest">{current.code}</span>. Anyone with this code can join, so only share it with people you want in.</p>}

      {!board ? <p className="text-sm font-semibold text-slate-500">Loading…</p> : board.rows.length === 0 ? <p className="text-sm font-semibold text-slate-600">Nobody is on this board yet.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Leaderboard</caption>
            <thead><tr className="text-xs font-black uppercase text-slate-500"><th className="py-2 pr-3">#</th><th className="py-2 pr-3">Nickname</th><th className="py-2 pr-3 text-right">Points</th>{kind === "tips" && <><th className="py-2 pr-3 text-right">Correct</th><th className="py-2 pr-3 text-right">Exact</th></>}<th className="py-2"><span className="sr-only">Report</span></th></tr></thead>
            <tbody>
              {board.rows.map((r, i) => (
                <tr key={`${r.rank}-${r.nickname}-${i}`} className={`border-t border-slate-100 ${r.fanId === "me" ? "bg-emerald-50 font-black" : ""}`}>
                  <td className="py-2 pr-3">{r.rank}</td><td className="py-2 pr-3">{r.nickname}{r.fanId === "me" ? " (you)" : ""}</td>
                  <td className="py-2 pr-3 text-right">{r.points}</td>{kind === "tips" && <><td className="py-2 pr-3 text-right">{r.correct}</td><td className="py-2 pr-3 text-right">{r.exact}</td></>}
                  <td className="py-2 text-right">
                    {signedIn && r.fanId !== "me" && (reporting === r.nickname ? (
                      <span className="inline-flex flex-wrap justify-end gap-1">
                        {[["offensive", "Offensive"], ["impersonation", "Pretending to be someone"], ["other", "Other"]].map(([k, label]) => (
                          <button key={k} type="button" onClick={() => report(r.nickname, k)} className="rounded-full border border-slate-300 px-2 py-0.5 text-[11px] font-bold text-slate-700">{label}</button>
                        ))}
                        <button type="button" onClick={() => setReporting(null)} className="px-1 text-[11px] font-bold text-slate-500">Cancel</button>
                      </span>
                    ) : <button type="button" aria-label={`Report the nickname ${r.nickname}`} onClick={() => setReporting(r.nickname)} className="text-[11px] font-bold text-slate-400 underline">Report</button>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {board.total > board.rows.length && <p className="pt-2 text-xs font-semibold text-slate-500">Top {board.rows.length} of {board.total} players.{board.me && board.me.rank > board.rows.length ? ` You are ${board.me.rank}.` : ""}</p>}
        </div>
      )}

      {current && <button type="button" onClick={() => leave(current)} className="text-xs font-black text-slate-500 underline">{current.mine ? "Close this group" : "Leave this group"}</button>}

      {signedIn ? (
        <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="grp-name" className="text-sm font-black text-slate-700">Start a private group</label>
            <div className="flex gap-2"><input id="grp-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Friday Night Tipsters" className="min-w-0 flex-1 rounded-xl border-2 border-slate-200 px-3 py-2 text-sm" />
              <button type="button" disabled={name.trim().length < 3} onClick={create} className={`${btn} bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40`}>Make</button></div>
          </div>
          <div className="space-y-2">
            <label htmlFor="grp-code" className="text-sm font-black text-slate-700">Have an invite code?</label>
            <div className="flex gap-2"><input id="grp-code" value={code} maxLength={12} onChange={(e) => setCode(e.target.value)} placeholder="ABCD2345" className="min-w-0 flex-1 rounded-xl border-2 border-slate-200 px-3 py-2 font-mono text-sm uppercase" />
              <button type="button" disabled={code.trim().length < 6} onClick={joinWithCode} className={`${btn} bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40`}>Join</button></div>
          </div>
          {msg && <p role="status" className="text-sm font-bold text-slate-700 sm:col-span-2">{msg}</p>}
        </div>
      ) : <p className="text-sm font-semibold text-slate-600">Sign in to start or join a private group.</p>}
    </section>
  );
}
