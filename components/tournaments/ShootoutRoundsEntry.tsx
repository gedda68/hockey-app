"use client";
// Shootout for a level final: goals from the first round (set number of shots each), then sudden death one for one.
import { validShootoutRounds, type ShootoutRounds } from "@/lib/competitions/finalsDecision";

export interface ShootoutDraftState { firstHome: string; firstAway: string; sudden: { home: boolean; away: boolean }[] }
export const EMPTY_SHOOTOUT: ShootoutDraftState = { firstHome: "", firstAway: "", sudden: [] };

export function draftToRounds(d: ShootoutDraftState): ShootoutRounds {
  return { first: { home: Number(d.firstHome), away: Number(d.firstAway) }, suddenDeath: d.sudden };
}

export default function ShootoutRoundsEntry({ takers, homeName, awayName, value, onChange }: { takers: number; homeName: string; awayName: string; value: ShootoutDraftState; onChange: (v: ShootoutDraftState) => void }) {
  const level = value.firstHome !== "" && value.firstHome === value.firstAway;
  const check = value.firstHome === "" || value.firstAway === "" ? null : validShootoutRounds(draftToRounds(value), takers);
  const toggle = (i: number, side: "home" | "away") => onChange({ ...value, sudden: value.sudden.map((p, n) => (n === i ? { ...p, [side]: !p[side] } : p)) });
  return (
    <div className="space-y-2 rounded-xl border-2 border-amber-200 bg-amber-50 p-3 text-xs font-bold text-slate-700">
      <p className="font-black uppercase text-amber-800">Level: a winner is needed (shootout)</p>
      <div className="flex flex-wrap items-center gap-2">
        <span>First round, goals from {takers} shots each:</span>
        <label>{homeName} <input type="number" min={0} max={takers} value={value.firstHome} onChange={(e) => onChange({ ...value, firstHome: e.target.value })} className="w-14 rounded-lg border px-2 py-1" /></label>
        <label>{awayName} <input type="number" min={0} max={takers} value={value.firstAway} onChange={(e) => onChange({ ...value, firstAway: e.target.value })} className="w-14 rounded-lg border px-2 py-1" /></label>
      </div>
      {level && (
        <div className="space-y-1">
          <p>Level after {takers} each: sudden death, one for one, until a pair separates the teams.</p>
          {value.sudden.map((p, i) => (
            <div key={i} className="flex items-center gap-3">
              <span className="w-16">Round {i + 1}</span>
              <label className="flex items-center gap-1"><input type="checkbox" checked={p.home} onChange={() => toggle(i, "home")} /> {homeName} scored</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={p.away} onChange={() => toggle(i, "away")} /> {awayName} scored</label>
              <button type="button" onClick={() => onChange({ ...value, sudden: value.sudden.filter((_, n) => n !== i) })} className="text-red-600">Remove</button>
            </div>
          ))}
          <button type="button" onClick={() => onChange({ ...value, sudden: [...value.sudden, { home: false, away: false }] })} className="rounded-lg bg-white px-2 py-1 font-black text-slate-700 ring-1 ring-slate-300">+ Sudden-death round</button>
        </div>
      )}
      {check && (check.ok
        ? <p className="text-emerald-700">Shootout: {homeName} {check.home} – {check.away} {awayName}. {check.winner === "home" ? homeName : awayName} wins.</p>
        : <p className="text-red-600">{check.error}</p>)}
    </div>
  );
}
