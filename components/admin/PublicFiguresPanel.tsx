"use client";

// Choose which season totals show on the public site. Counts only; anything under the minimum is never shown.
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

interface Row { key: string; label: string; value: number; enabled: boolean; shown: boolean }

export default function PublicFiguresPanel({ base }: { base: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [min, setMin] = useState(5);
  const [canEdit, setCanEdit] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await fetch(`${base}/public-figures`, { credentials: "include" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Couldn't load");
      setRows(j.preview); setMin(j.min); setCanEdit(j.canEdit); setPicked((j.preview as Row[]).filter((x) => x.enabled).map((x) => x.key)); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't load"); }
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  async function save() {
    setBusy(true);
    try {
      const r = await fetch(`${base}/public-figures`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: picked }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Couldn't save");
      toast.success("Public figures saved"); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save"); }
    finally { setBusy(false); }
  }

  if (error) return <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>;
  if (!rows) return <div className="h-40 animate-pulse rounded-2xl bg-slate-200/70" />;
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
      <div>
        <h3 className="font-black text-slate-800">Public figures</h3>
        <p className="text-sm text-slate-600">Choose season totals to show on your public website. Totals only: no names and no splits. A figure under {min} is never shown, so nobody can be picked out.</p>
      </div>
      <ul className="divide-y divide-slate-100">
        {rows.map((r) => (
          <li key={r.key} className="flex flex-wrap items-center gap-3 py-2">
            <label className="flex flex-1 items-center gap-2 font-semibold text-slate-800">
              <input type="checkbox" disabled={!canEdit} checked={picked.includes(r.key)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.key] : p.filter((x) => x !== r.key)))} />
              {r.label}
            </label>
            <span className="text-sm tabular-nums text-slate-700">{r.value.toLocaleString("en-AU")}</span>
            {!r.shown && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-black text-amber-800">Too small to show</span>}
          </li>
        ))}
      </ul>
      {canEdit ? <button disabled={busy} onClick={() => void save()} className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-black text-white disabled:opacity-50">Save</button> : <p className="text-xs text-slate-500">Only administrators and committee can change this.</p>}
      <p className="text-xs text-slate-500">They appear on your home page (associations) and on the “This season in numbers” page at /figures.</p>
    </section>
  );
}
