"use client";

// Squad size for a competition that plays a smaller game (juniors, say): how many players make a side and the fewest
// that can take the field. Blank means the standard 11 and 7. Takes effect on the next squad that is saved.
import { useEffect, useState } from "react";
import { MIN_TO_TAKE_FIELD, SIDE } from "@/lib/teams/squadStatus";

export default function SquadRulesPanel({ url }: { url: string }) {
  const [ready, setReady] = useState(false);
  const [side, setSide] = useState<number>(SIDE);
  const [min, setMin] = useState<number>(MIN_TO_TAKE_FIELD);
  const [custom, setCustom] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    void (async () => {
      const r = await fetch(url, { credentials: "include" }).catch(() => null);
      const j = r && r.ok ? await r.json().catch(() => null) : null;
      if (j) {
        const rules = j.squadRules;
        if (rules && Number.isInteger(rules.side)) { setCustom(true); setSide(rules.side); setMin(rules.minToPlay); }
        setReady(true);
      }
    })();
  }, [url]);
  if (!ready) return null;
  async function save(next: { side: number; minToPlay: number } | null) {
    setMsg("");
    const r = await fetch(url, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ squadRules: next }) }).catch(() => null);
    if (r?.ok) setMsg(next ? `Saved: ${next.side} a side, at least ${next.minToPlay} to take the field.` : `Back to the standard ${SIDE} a side, at least ${MIN_TO_TAKE_FIELD}.`);
    else { const j = r ? await r.json().catch(() => ({})) : {}; setMsg(j.error ?? "Could not save that."); }
  }
  function changeSide(v: number) { setSide(v); if (min > v) setMin(v); }
  return (
    <fieldset className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <legend className="px-1 text-sm font-black text-slate-800">Squad size</legend>
      <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
        <input type="checkbox" checked={custom} onChange={(e) => { setCustom(e.target.checked); if (!e.target.checked) { setSide(SIDE); setMin(MIN_TO_TAKE_FIELD); void save(null); } }} />
        This competition plays a smaller game
      </label>
      {custom && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-bold text-slate-600">Players in a side
            <input type="number" min={5} max={SIDE} value={side} onChange={(e) => changeSide(Math.min(SIDE, Math.max(5, Number(e.target.value) || 5)))} className="mt-1 block w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
          </label>
          <label className="text-xs font-bold text-slate-600">Fewest to take the field
            <input type="number" min={3} max={side} value={min} onChange={(e) => setMin(Math.min(side, Math.max(3, Number(e.target.value) || 3)))} className="mt-1 block w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
          </label>
          <button type="button" onClick={() => void save({ side, minToPlay: min })} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-black text-white">Save</button>
        </div>
      )}
      {msg && <p role="status" className="text-xs font-bold text-slate-600">{msg}</p>}
    </fieldset>
  );
}
