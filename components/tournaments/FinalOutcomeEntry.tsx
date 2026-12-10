"use client";
// A level final, played out period by period: each extra-time period is added as it is played (with the players on the
// field and the goals), then a shootout if still level, or — for a placing game only — a declared draw.
import { useMemo } from "react";
import ShootoutRoundsEntry, { type ShootoutDraftState } from "./ShootoutRoundsEntry";
import { DECIDED_BY_LABEL, plannedPeriods, runPeriods, type FinalDecision } from "@/lib/competitions/finalOutcome";
import type { KnockoutStage } from "@/lib/competitions/tieBreaks";

export interface FinalDraft { periods: { home: string; away: string }[]; shootout: ShootoutDraftState; declare: boolean; reason: string }
export const emptyFinalDraft = (d?: FinalDecision | null): FinalDraft => ({
  periods: (d?.periods ?? []).map((p) => ({ home: String(p.homeGoals), away: String(p.awayGoals) })),
  shootout: { firstHome: d?.shootout ? String(d.shootout.first.home) : "", firstAway: d?.shootout ? String(d.shootout.first.away) : "", sudden: d?.shootout?.suddenDeath ?? [] },
  declare: d?.decidedBy === "declared_draw", reason: d?.declaredDraw?.reason ?? "",
});

export default function FinalOutcomeEntry({ stages, takers, regulation, homeName, awayName, placing, value, onChange }: {
  stages: KnockoutStage[]; takers: number; regulation: { home: number; away: number }; homeName: string; awayName: string; placing: boolean; value: FinalDraft; onChange: (v: FinalDraft) => void;
}) {
  const plan = useMemo(() => plannedPeriods(stages), [stages]);
  const run = useMemo(() => runPeriods(stages, regulation, value.periods.map((p) => ({ home: p.home === "" ? NaN : Number(p.home), away: p.away === "" ? NaN : Number(p.away) }))), [stages, regulation, value.periods]);
  const set = (i: number, side: "home" | "away", v: string) => onChange({ ...value, periods: value.periods.map((p, n) => (n === i ? { ...p, [side]: v } : p)) });
  const specs = run.ok ? run.periods : [];
  const next = run.ok ? run.next : null;
  const decided = run.ok && run.decided;
  return (
    <div className="space-y-2 rounded-xl border-2 border-amber-200 bg-amber-50 p-3 text-xs font-bold text-slate-700">
      <p className="font-black uppercase text-amber-800">Level at full time ({regulation.home}–{regulation.away}): {placing ? "a winner, or a declared draw," : "a winner"} is needed</p>
      {plan.length > 0 && (
        <ol className="space-y-1">
          {value.periods.map((p, i) => {
            const spec = specs[i] ?? plan[i] ?? plan[plan.length - 1];
            return (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <span className="w-56">{spec?.label ?? `Period ${i + 1}`} · {spec?.minutes} min{spec?.players ? ` · ${spec.players} v ${spec.players}` : ""}{spec?.sudden ? " · first goal wins" : ""}</span>
                <label>{homeName} <input type="number" min={0} value={p.home} onChange={(e) => set(i, "home", e.target.value)} className="w-12 rounded-lg border px-2 py-1" /></label>
                <label>{awayName} <input type="number" min={0} value={p.away} onChange={(e) => set(i, "away", e.target.value)} className="w-12 rounded-lg border px-2 py-1" /></label>
                {i === value.periods.length - 1 && <button type="button" onClick={() => onChange({ ...value, periods: value.periods.slice(0, -1) })} className="text-red-600">Remove</button>}
              </li>
            );
          })}
        </ol>
      )}
      {run.ok && decided && <p className="text-emerald-700">Settled in {DECIDED_BY_LABEL[run.decidedBy!]}: {run.home}–{run.away}, {run.decided === "home" ? homeName : awayName} wins.</p>}
      {run.ok && !decided && next && !value.declare && (
        <button type="button" onClick={() => onChange({ ...value, periods: [...value.periods, { home: "0", away: "0" }] })} className="rounded-lg bg-white px-2 py-1 font-black text-slate-700 ring-1 ring-slate-300">
          + Play {next.label} ({next.minutes} min{next.players ? `, ${next.players} v ${next.players}` : ""})
        </button>
      )}
      {!run.ok && <p className="text-red-600">{run.error}</p>}
      {run.ok && !decided && !value.declare && (!next || !next.sudden) && <ShootoutRoundsEntry takers={takers} homeName={homeName} awayName={awayName} value={value.shootout} onChange={(s) => onChange({ ...value, shootout: s })} />}
      {placing && run.ok && !decided && (
        <div className="space-y-1 border-t border-amber-200 pt-2">
          <label className="flex items-center gap-2"><input type="checkbox" checked={value.declare} onChange={(e) => onChange({ ...value, declare: e.target.checked })} /> Declare a draw (time constraints etc.): both teams take the higher position</label>
          {value.declare && <input value={value.reason} onChange={(e) => onChange({ ...value, reason: e.target.value })} placeholder="Reason, e.g. time constraints" maxLength={300} className="w-full rounded-lg border px-2 py-1" />}
        </div>
      )}
    </div>
  );
}

export function draftToPayload(d: FinalDraft, stages: KnockoutStage[], regulation: { home: number; away: number }) {
  const extraTime = d.periods.map((p) => ({ home: Number(p.home), away: Number(p.away) }));
  if (d.declare) return { extraTime, declareDraw: { reason: d.reason } };
  const run = runPeriods(stages, regulation, extraTime);
  const so = d.shootout;
  const wantsShootout = run.ok && !run.decided && so.firstHome !== "" && so.firstAway !== "";
  return { extraTime, ...(wantsShootout ? { shootoutRounds: { first: { home: Number(so.firstHome), away: Number(so.firstAway) }, suddenDeath: so.sudden } } : {}) };
}
