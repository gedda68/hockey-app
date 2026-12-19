"use client";

// "Check against fixtures": shifts made from fixtures go out of date when a match moves or is called off. Preview, then apply.
import { askConfirm } from "@/lib/ui/dialogs";
import { useState } from "react";
import { toast } from "sonner";

type Result = { checked: number; missing: number; applied: boolean; emailed?: number; moved: { shiftId: string; label: string; from: { date: string; startTime: string; endTime: string }; to: { date: string; startTime: string; endTime: string } }[]; cancelled: { shiftId: string; label: string; date: string; startTime: string }[] };

async function post(dryRun: boolean): Promise<Result> {
  const r = await fetch("/api/admin/volunteer-shifts/sync-fixtures", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dryRun }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Failed");
  return d;
}

export default function ShiftSync({ onDone }: { onDone: () => void }) {
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (dryRun: boolean) => {
    setBusy(true);
    try {
      const d = await post(dryRun);
      setRes(d);
      if (!dryRun) { toast.success(`Shifts updated${d.emailed ? `, ${d.emailed} volunteers emailed` : ""}`); onDone(); }
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  };
  const changes = (res?.moved.length ?? 0) + (res?.cancelled.length ?? 0);
  const btn = "rounded-xl px-4 py-2 text-sm font-black disabled:opacity-50";
  return (
    <div className="space-y-2 rounded-2xl border-2 border-slate-100 bg-white p-4">
      <p className="font-black text-slate-900">Check shifts against fixtures</p>
      <p className="text-sm text-slate-600">If a match has moved or been called off, its shifts are updated or cancelled and the volunteers on them are emailed. Shifts you made by hand are never changed.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => run(true)} className={`${btn} border-2 border-slate-200 text-slate-700`}>Check now</button>
        {res && !res.applied && changes > 0 && <button type="button" disabled={busy} onClick={async () => { if ((await askConfirm(`Update ${changes} shifts and email the volunteers on them?`))) void run(false); }} className={`${btn} bg-[var(--brand-frame,#06054e)] text-white`}>Update {changes} shifts</button>}
      </div>
      {res && (
        <div className="space-y-1 text-sm font-semibold text-slate-700">
          <p>{res.checked} upcoming shifts checked. {changes === 0 ? "All match their fixtures." : `${res.moved.length} moved, ${res.cancelled.length} no longer needed.`}{res.missing > 0 ? ` ${res.missing} fixtures have no shift yet.` : ""}</p>
          {res.moved.map((m) => <p key={m.shiftId}>{m.label}: {m.from.date} {m.from.startTime} → {m.to.date} {m.to.startTime}</p>)}
          {res.cancelled.map((c) => <p key={c.shiftId} className="text-red-700">{c.label}: {c.date} {c.startTime} (match not on)</p>)}
        </div>
      )}
    </div>
  );
}
