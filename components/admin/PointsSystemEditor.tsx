"use client";
// Ladder points for a competition or tournament, with presets and a plain-language summary.
import { SHOOTOUT_BONUS_POINTS, STANDARD_POINTS, describePoints, type PointsSystem } from "@/lib/competitions/pointsSystem";

type NumKey = Exclude<keyof PointsSystem, "shootouts">;
const BASE: [NumKey, string][] = [["pointsWin", "Win"], ["pointsDraw", "Draw"], ["pointsLoss", "Loss"]];
const SO: [NumKey, string][] = [["pointsShootoutWin", "Drawn, won on shootout"], ["pointsShootoutLoss", "Drawn, lost on shootout"]];
const FORFEIT: [NumKey, string][] = [["pointsForfeitWin", "Forfeit: winner"], ["pointsForfeitLoss", "Forfeit: forfeiting team"]];

export default function PointsSystemEditor({ value, onChange, disabled = false }: { value: PointsSystem; onChange: (v: PointsSystem) => void; disabled?: boolean }) {
  const same = (a: PointsSystem, b: PointsSystem) => (Object.keys(STANDARD_POINTS) as (keyof PointsSystem)[]).every((k) => Boolean(a[k]) === Boolean(b[k]) && (typeof a[k] !== "number" || a[k] === b[k]));
  const fields = [...BASE, ...(value.shootouts ? SO : []), ...FORFEIT];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {([["Standard 3-1-0", STANDARD_POINTS], ["4-1-0 with shootout bonus", SHOOTOUT_BONUS_POINTS]] as const).map(([label, p]) => (
          <button key={label} type="button" disabled={disabled} onClick={() => onChange({ ...p })} className={`rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide ${same(value, p) ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-slate-100 text-slate-600"}`}>{label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {fields.map(([k, label]) => (
          <label key={k} className="text-[10px] font-black uppercase text-slate-500">{label}
            <input type="number" min={-10} max={20} disabled={disabled} value={value[k]} onChange={(e) => { const n = Math.trunc(Number(e.target.value)); onChange({ ...value, [k]: Number.isFinite(n) ? Math.max(-10, Math.min(20, n)) : 0 }); }} className="mt-1 w-full rounded-xl border-2 border-slate-200 px-3 py-2 font-mono text-sm font-bold" />
          </label>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" disabled={disabled} checked={Boolean(value.shootouts)} onChange={(e) => onChange({ ...value, shootouts: e.target.checked })} /> Drawn matches are decided by a shootout (the ladder shows shootout wins and losses)</label>
      <p className="text-[11px] font-semibold text-slate-500">{describePoints(value)}</p>
    </div>
  );
}
