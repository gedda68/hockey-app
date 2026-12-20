"use client";

// Optional promotion and relegation for one season competition. Off unless switched on; it only matters when the
// competition has two or more divisions. When on, the ladder marks the places that go up and down and the season rollover
// starts from the same numbers (it can still be changed for any one rollover, and any team can be kept where it is).
import { useEffect, useState } from "react";
import { PR_MAX, PR_OFF, describePromotionRelegation, readPromotionRelegation, type PromotionRelegation } from "@/lib/competitions/promotionRelegation";

export default function PromotionRelegationPanel({ url }: { url: string }) {
  const [ready, setReady] = useState(false);
  const [cfg, setCfg] = useState<PromotionRelegation>(PR_OFF);
  const [divisions, setDivisions] = useState(0);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    void (async () => {
      const r = await fetch(url, { credentials: "include" }).catch(() => null);
      const j = r && r.ok ? await r.json().catch(() => null) : null;
      if (j) { setCfg(readPromotionRelegation(j.promotionRelegation)); setDivisions(Array.isArray(j.divisions) ? j.divisions.length : 0); }
      setReady(true);
    })();
  }, [url]);

  async function save(next: PromotionRelegation) {
    setCfg(next); setMsg("");
    const r = await fetch(url, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ promotionRelegation: next }) }).catch(() => null);
    if (r?.ok) setMsg("Saved.");
    else { const j = r ? await r.json().catch(() => ({})) : {}; setMsg(j.error ?? "Could not save that."); }
  }

  if (!ready) return <p role="status" className="text-sm font-semibold text-slate-500">Loading…</p>;
  const num = "mt-1 block w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-sm";
  const clamp = (v: string) => Math.min(PR_MAX, Math.max(0, Math.floor(Number(v)) || 0));
  return (
    <fieldset className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <legend className="px-1 text-sm font-black text-slate-800">Promotion and relegation (optional)</legend>
      <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
        <input type="checkbox" checked={cfg.enabled} onChange={(e) => void save({ ...cfg, enabled: e.target.checked })} />
        Move teams between divisions at the end of the season
      </label>
      {cfg.enabled && (
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-xs font-bold text-slate-600">Teams promoted from each division
            <input type="number" min={0} max={PR_MAX} className={num} value={cfg.promote} onChange={(e) => setCfg({ ...cfg, promote: clamp(e.target.value) })} onBlur={() => void save(cfg)} />
          </label>
          <label className="text-xs font-bold text-slate-600">Teams relegated from each division
            <input type="number" min={0} max={PR_MAX} className={num} value={cfg.relegate} onChange={(e) => setCfg({ ...cfg, relegate: clamp(e.target.value) })} onBlur={() => void save(cfg)} />
          </label>
        </div>
      )}
      <p className="text-xs font-semibold text-slate-500">{describePromotionRelegation(cfg)}</p>
      {cfg.enabled && divisions < 2 && <p className="text-xs font-bold text-amber-700">This competition has fewer than two divisions, so nothing will move until a second division is added.</p>}
      {msg && <p role="status" className="text-xs font-bold text-slate-600">{msg}</p>}
    </fieldset>
  );
}
