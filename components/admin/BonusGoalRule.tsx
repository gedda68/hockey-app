"use client";

// The optional "bonus goal" rule, for any match: after a field goal, the scorer has one attempt against the keeper
// for an extra goal. Chosen when a competition or tournament is set up, and can be switched on or off later.

export default function BonusGoalRule({ checked, onChange, disabled = false }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3">
      <label className="flex items-start gap-2 text-sm font-bold text-slate-800">
        <input type="checkbox" className="mt-0.5 h-4 w-4" disabled={disabled} checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span>
          Bonus goal rule (optional)
          <span className="mt-0.5 block text-xs font-semibold text-slate-600">
            After a field goal, or a penalty stroke goal awarded from open play, the scorer takes one shootout attempt against the opposing goalkeeper. If it scores, the team is awarded an extra goal, shown in its own colour on the score sheet. Nothing is awarded after a goal from a penalty corner, or a stroke that came from a penalty corner. You can switch this on or off at any time, even after play has started.
          </span>
        </span>
      </label>
    </div>
  );
}
