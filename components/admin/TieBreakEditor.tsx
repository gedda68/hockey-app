"use client";
// Tie-breaks chosen when a competition or tournament is created: the ladder order, and how a drawn final or cross-over is settled.
import { DEFAULT_LADDER_ORDER, KNOCKOUT_PRESETS, LADDER_CRITERION_LABEL, describeKnockoutTieBreak, type KnockoutStage, type LadderCriterion } from "@/lib/competitions/tieBreaks";

const inp = "w-20 rounded-lg border-2 border-slate-200 px-2 py-1 text-xs font-bold";

export default function TieBreakEditor({ order, onOrder, stages, onStages, disabled = false }: { order: LadderCriterion[]; onOrder: (o: LadderCriterion[]) => void; stages: KnockoutStage[]; onStages: (s: KnockoutStage[]) => void; disabled?: boolean }) {
  const rest = order.slice(1);
  const unused = (["gd", "h2h", "gf"] as LadderCriterion[]).filter((c) => !order.includes(c));
  const move = (i: number, d: -1 | 1) => { const r = [...rest]; const j = i + d; if (j < 0 || j >= r.length) return; [r[i], r[j]] = [r[j], r[i]]; onOrder(["points", ...r]); };
  const setStage = (i: number, patch: Partial<KnockoutStage>) => onStages(stages.map((s, n) => (n === i ? ({ ...s, ...patch } as KnockoutStage) : s)));
  const hasShootout = stages.some((s) => s.type === "shootout");
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-xs font-black uppercase text-slate-500">Teams level on the ladder: decided by, in order</p>
        <ol className="space-y-1">
          <li className="rounded-lg bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-600">1. {LADDER_CRITERION_LABEL.points}</li>
          {rest.map((c, i) => (
            <li key={c} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700">
              <span className="flex-1">{i + 2}. {LADDER_CRITERION_LABEL[c]}</span>
              <button type="button" disabled={disabled || i === 0} onClick={() => move(i, -1)} aria-label="Move up" className="px-1 disabled:opacity-30">↑</button>
              <button type="button" disabled={disabled || i === rest.length - 1} onClick={() => move(i, 1)} aria-label="Move down" className="px-1 disabled:opacity-30">↓</button>
              <button type="button" disabled={disabled} onClick={() => onOrder(["points", ...rest.filter((x) => x !== c)])} className="text-red-600">Remove</button>
            </li>
          ))}
        </ol>
        {unused.length > 0 && <div className="flex flex-wrap gap-2">{unused.map((c) => <button key={c} type="button" disabled={disabled} onClick={() => onOrder([...order, c])} className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-black text-slate-600">+ {LADDER_CRITERION_LABEL[c]}</button>)}</div>}
        <p className="text-[11px] font-semibold text-slate-500">If teams are still level after these, the ladder marks them as level and the organisers decide (for example a shootout).</p>
        <button type="button" disabled={disabled} onClick={() => onOrder([...DEFAULT_LADDER_ORDER])} className="text-[11px] font-black text-slate-500 underline">Reset to the standard order</button>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-black uppercase text-slate-500">Drawn semi-finals, cross-overs and finals</p>
        <div className="flex flex-wrap gap-2">
          {KNOCKOUT_PRESETS.map((p) => (
            <button key={p.key} type="button" disabled={disabled} onClick={() => onStages(p.stages.map((s) => ({ ...s })))} className={`rounded-xl px-3 py-1.5 text-[11px] font-black ${JSON.stringify(p.stages) === JSON.stringify(stages) ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-slate-100 text-slate-600"}`}>{p.label}</button>
          ))}
        </div>
        <ol className="space-y-2">
          {stages.map((s, i) => (
            <li key={i} className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-slate-100 px-3 py-2 text-xs font-bold text-slate-700">
              <span>{i + 1}.</span>
              {s.type === "extra_time" && (<>
                <span>Extra time</span>
                <label>minutes each way <input type="number" min={1} max={30} disabled={disabled} value={s.minutesEachWay} onChange={(e) => setStage(i, { minutesEachWay: Math.max(1, Math.min(30, Math.trunc(Number(e.target.value)) || 1)) })} className={inp} /></label>
                <label className="flex items-center gap-1"><input type="checkbox" disabled={disabled} checked={s.goldenGoal} onChange={(e) => setStage(i, { goldenGoal: e.target.checked })} /> golden goal</label>
              </>)}
              {s.type === "reduced_extra_time" && (<>
                <span>Reduced-player extra time</span>
                <label>period minutes <input type="number" min={1} max={15} disabled={disabled} value={s.periodMinutes} onChange={(e) => setStage(i, { periodMinutes: Math.max(1, Math.min(15, Math.trunc(Number(e.target.value)) || 1)) })} className={inp} /></label>
                <label>start with <input type="number" min={4} max={11} disabled={disabled} value={s.startPlayers} onChange={(e) => setStage(i, { startPlayers: Math.max(4, Math.min(11, Math.trunc(Number(e.target.value)) || 11)) })} className={inp} /></label>
                <label>remove per period <input type="number" min={1} max={4} disabled={disabled} value={s.removePerPeriod} onChange={(e) => setStage(i, { removePerPeriod: Math.max(1, Math.min(4, Math.trunc(Number(e.target.value)) || 2)) })} className={inp} /></label>
                <label>sudden death at <input type="number" min={2} max={6} disabled={disabled} value={s.finalPlayers} onChange={(e) => setStage(i, { finalPlayers: Math.max(2, Math.min(6, Math.trunc(Number(e.target.value)) || 3)) })} className={inp} /></label>
              </>)}
              {s.type === "shootout" && (<>
                <select disabled={disabled} value={s.kind} onChange={(e) => setStage(i, { kind: e.target.value as "penalty_shootout" | "stroke_shootout" })} className="rounded-lg border-2 border-slate-200 px-2 py-1 text-xs"><option value="penalty_shootout">Penalty shootout</option><option value="stroke_shootout">Penalty stroke shootout</option></select>
                <label>taken by each team <input type="number" min={1} max={11} disabled={disabled} value={s.takers} onChange={(e) => setStage(i, { takers: Math.max(1, Math.min(11, Math.trunc(Number(e.target.value)) || 5)) })} className={inp} /></label>
                <label className="flex items-center gap-1"><input type="checkbox" disabled={disabled} checked={s.suddenDeath} onChange={(e) => setStage(i, { suddenDeath: e.target.checked })} /> then sudden death</label>
              </>)}
              <button type="button" disabled={disabled} onClick={() => onStages(stages.filter((_, n) => n !== i))} className="ml-auto text-red-600">Remove</button>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={disabled || hasShootout} onClick={() => onStages([...stages, { type: "extra_time", minutesEachWay: 5, goldenGoal: false }])} className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-black text-slate-600 disabled:opacity-40">+ Extra time</button>
          <button type="button" disabled={disabled || hasShootout} onClick={() => onStages([...stages, { type: "reduced_extra_time", periodMinutes: 5, startPlayers: 11, removePerPeriod: 2, finalPlayers: 3 }])} className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-black text-slate-600 disabled:opacity-40">+ Reduced-player extra time</button>
          <button type="button" disabled={disabled || hasShootout} onClick={() => onStages([...stages, { type: "shootout", kind: "stroke_shootout", takers: 5, suddenDeath: true }])} className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-black text-slate-600 disabled:opacity-40">+ Shootout</button>
        </div>
        <p className="text-[11px] font-semibold text-slate-500">{describeKnockoutTieBreak(stages)}</p>
        <p className="text-[11px] font-semibold text-slate-400">These are fixed once play starts.</p>
      </div>
    </div>
  );
}
