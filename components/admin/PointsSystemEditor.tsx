"use client";
// Ladder points for a competition or tournament, with presets and a plain-language summary.
import { SHOOTOUT_BONUS_POINTS, STANDARD_POINTS, describePoints, type PointsSystem } from "@/lib/competitions/pointsSystem";

const FIELDS: [keyof PointsSystem, string][] = [
  ["pointsWin", "Win"], ["pointsDraw", "Draw"], ["pointsLoss", "Loss"],
  ["pointsShootoutWin", "Drawn, won on shootout"], ["pointsShootoutLoss", "Drawn, lost on shootout"],
  ["pointsForfeitWin", "Forfeit: winner"], ["pointsForfeitLoss", "Forfeit: forfeiting team"],
];

export default function PointsSystemEditor({ value, onChange, disabled = false }: { value: PointsSystem; onChange: (v: PointsSystem) => void; disabled?: boolean }) {
  const same = (a: PointsSystem, b: PointsSystem) => (Object.keys(a) as (keyof PointsSystem)[]).every((k) => a[k] === b[k]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {([["Standard 3-1-0", STANDARD_POINTS], ["4-1-0 with shootout bonus", SHOOTOUT_BONUS_POINTS]] as const).map(([label, p]) => (
          <button key={label} type="button" disabled={disabled} onClick={() => onChange({ ...p })} className={`rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide ${same(value, p) ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-slate-100 text-slate-600"}`}>{label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {FIELDS.map(([k, label]) => (
          <label key={k} className="text-[10px] font-black uppercase text-slate-500">{label}
            <input type="number" min={-10} max={20} disabled={disabled} value={value[k]} onChange={(e) => { const n = Math.trunc(Number(e.target.value)); onChange({ ...value, [k]: Number.isFinite(n) ? Math.max(-10, Math.min(20, n)) : 0 }); }} className="mt-1 w-full rounded-xl border-2 border-slate-200 px-3 py-2 font-mono text-sm font-bold" />
          </label>
        ))}
      </div>
      <p className="text-[11px] font-semibold text-slate-500">{describePoints(value)}</p>
    </div>
  );
}
