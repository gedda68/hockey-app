"use client";

// Players and goals for one rep tournament game: who played for each side, and goals, assists, saves and cards.
import { useEffect, useState } from "react";

type Person = { memberId: string; name: string };
type Side = "home" | "away";
type Ev = { kind: string; side: Side; memberId: string; assistMemberId: string | null; minute: number | null };
type Sheet = { liveScored?: boolean; home: { teamName: string; squad: Person[] }; away: { teamName: string; squad: Person[] }; homePlayerIds: string[]; awayPlayerIds: string[]; events: Ev[] };

const KINDS: Array<[string, string]> = [["goal", "Goal"], ["penalty_stroke_goal", "Penalty stroke goal"], ["shootout_goal", "Shootout goal"], ["gk_save", "Goalkeeper save"], ["green_card", "Green card"], ["yellow_card", "Yellow card"], ["red_card", "Red card"]];
const kindLabel = (k: string) => KINDS.find(([v]) => v === k)?.[1] ?? k;

export default function MatchSheetModal({ apiBase, fixtureId, onClose }: { apiBase: string; fixtureId: string; onClose: () => void }) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [played, setPlayed] = useState<Record<Side, string[]>>({ home: [], away: [] });
  const [events, setEvents] = useState<Ev[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{ side: Side; kind: string; memberId: string; assist: string }>({ side: "home", kind: "goal", memberId: "", assist: "" });
  const url = `${apiBase}/fixtures/${encodeURIComponent(fixtureId)}/sheet`;

  useEffect(() => {
    void (async () => {
      const r = await fetch(url, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(j.error ?? "Could not load the match sheet."); return; }
      setSheet(j as Sheet); setPlayed({ home: j.homePlayerIds ?? [], away: j.awayPlayerIds ?? [] }); setEvents(j.events ?? []);
    })();
  }, [url]);

  const nameOf = (id: string) => [...(sheet?.home.squad ?? []), ...(sheet?.away.squad ?? [])].find((p) => p.memberId === id)?.name ?? id;
  const toggle = (side: Side, id: string) => {
    const on = played[side].includes(id);
    if (on) setEvents((ev) => ev.filter((e) => !(e.side === side && (e.memberId === id || e.assistMemberId === id))));
    setPlayed((p) => ({ ...p, [side]: on ? p[side].filter((x) => x !== id) : [...p[side], id] }));
  };
  const add = () => {
    if (!draft.memberId) return;
    setEvents((ev) => [...ev, { kind: draft.kind, side: draft.side, memberId: draft.memberId, assistMemberId: draft.kind === "goal" && draft.assist ? draft.assist : null, minute: null }]);
    setDraft((d) => ({ ...d, memberId: "", assist: "" }));
  };
  const save = async () => {
    setBusy(true); setMsg("");
    const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ homePlayerIds: played.home, awayPlayerIds: played.away, events }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setMsg(r.ok ? "Saved." : j.error ?? "Could not save.");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Players and goals">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-lg font-black text-slate-900">Players and goals</h2>
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-1 text-sm font-bold text-slate-600 hover:bg-slate-100">Close</button>
        </div>
        {!sheet ? <p className="mt-4 text-sm text-slate-600">{msg || "Loading…"}</p> : (
          <>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {(["home", "away"] as Side[]).map((side) => (
                <fieldset key={side} className="rounded-xl border border-slate-200 p-3">
                  <legend className="px-1 text-sm font-black text-slate-800">{sheet[side].teamName} — who played</legend>
                  {sheet[side].squad.length === 0 && <p className="text-xs text-slate-500">No tournament squad named for this team yet.</p>}
                  {sheet[side].squad.map((p) => (
                    <label key={p.memberId} className="flex items-center gap-2 py-1 text-sm">
                      <input type="checkbox" checked={played[side].includes(p.memberId)} onChange={() => toggle(side, p.memberId)} /> {p.name}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>

            {sheet.liveScored ? (
              <p className="mt-4 rounded-xl bg-violet-50 p-3 text-sm font-semibold text-violet-900">This game was scored live, so its goals, saves, cards and shootout are changed on the live scoring screen. Here you can still change who played.</p>
            ) : (
            <div className="mt-4 rounded-xl border border-slate-200 p-3">
              <p className="text-sm font-black text-slate-800">Goals, saves and cards</p>
              <div className="mt-2 flex flex-wrap items-end gap-2 text-sm">
                <select aria-label="Team" value={draft.side} onChange={(e) => setDraft({ ...draft, side: e.target.value as Side, memberId: "", assist: "" })} className="rounded-lg border border-slate-300 px-2 py-1.5">
                  <option value="home">{sheet.home.teamName}</option><option value="away">{sheet.away.teamName}</option>
                </select>
                <select aria-label="What happened" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1.5">{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                <select aria-label="Player" value={draft.memberId} onChange={(e) => setDraft({ ...draft, memberId: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1.5">
                  <option value="">Player…</option>{played[draft.side].map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}
                </select>
                {draft.kind === "goal" && (
                  <select aria-label="Assist" value={draft.assist} onChange={(e) => setDraft({ ...draft, assist: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1.5">
                    <option value="">No assist</option>{played[draft.side].filter((id) => id !== draft.memberId).map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}
                  </select>
                )}
                <button type="button" onClick={add} disabled={!draft.memberId} className="rounded-lg bg-slate-800 px-3 py-1.5 font-bold text-white disabled:opacity-40">Add</button>
              </div>
              <ul className="mt-3 divide-y divide-slate-100 text-sm">
                {events.length === 0 && <li className="py-2 text-slate-500">Nothing added yet.</li>}
                {events.map((e, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 py-1.5">
                    <span>{kindLabel(e.kind)} — <strong>{nameOf(e.memberId)}</strong> ({e.side === "home" ? sheet.home.teamName : sheet.away.teamName}){e.assistMemberId ? `, assist ${nameOf(e.assistMemberId)}` : ""}</span>
                    <button type="button" onClick={() => setEvents(events.filter((_, j) => j !== i))} className="text-xs font-bold text-red-600 hover:underline">Remove</button>
                  </li>
                ))}
              </ul>
            </div>
            )}

            <div className="mt-4 flex items-center gap-3">
              <button type="button" onClick={() => void save()} disabled={busy} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-black text-white disabled:opacity-50">{busy ? "Saving…" : "Save players and goals"}</button>
              {msg && <span role="status" className="text-sm text-slate-700">{msg}</span>}
            </div>
            <p className="mt-3 text-xs text-slate-500">Only the number of cards is kept, never the reason. Counts show on a player&apos;s public page once the game is published and its result is in.</p>
          </>
        )}
      </div>
    </div>
  );
}
