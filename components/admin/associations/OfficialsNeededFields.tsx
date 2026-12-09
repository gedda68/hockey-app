// Part of creating a competition or tournament: which technical roles it needs and how many officials each association supplies.
"use client";

import { useEffect, useState } from "react";

export interface TechReq { roleKey: string; scope: "competition" | "match"; count: number }
export interface OfficialsNeeded { requirements: TechReq[]; umpires: number; technical: number }
export const NO_OFFICIALS: OfficialsNeeded = { requirements: [], umpires: 0, technical: 0 };

export default function OfficialsNeededFields({ associationId, value, onChange }: { associationId: string; value: OfficialsNeeded; onChange: (v: OfficialsNeeded) => void }) {
  const [roles, setRoles] = useState<{ key: string; label: string }[]>([]);
  useEffect(() => {
    fetch(`/api/admin/associations/${encodeURIComponent(associationId)}/technical-register`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : { roles: [] })).then((j) => setRoles(j.roles ?? [])).catch(() => setRoles([]));
  }, [associationId]);
  const set = (k: string, patch: Partial<TechReq> | null) => {
    const cur = value.requirements;
    const next = patch === null ? cur.filter((r) => r.roleKey !== k) : cur.some((r) => r.roleKey === k) ? cur.map((r) => (r.roleKey === k ? { ...r, ...patch } : r)) : [...cur, { roleKey: k, scope: "competition" as const, count: 1, ...patch }];
    onChange({ ...value, requirements: next });
  };
  const num = "w-16 rounded-lg border-2 border-slate-200 px-2 py-1 text-xs";
  return (
    <div className="space-y-3 rounded-2xl border-2 border-slate-100 p-4">
      <h3 className="text-sm font-black text-slate-800">Officials needed</h3>
      <p className="text-xs font-semibold text-slate-500">Technical roles to fill, drawn from the participating associations&apos; technical registers, and what each association must supply.</p>
      <div className="space-y-2">
        {roles.map((r) => {
          const q = value.requirements.find((x) => x.roleKey === r.key);
          return (
            <div key={r.key} className="flex flex-wrap items-center gap-3 text-sm font-semibold text-slate-700">
              <label className="flex w-64 items-center gap-2"><input type="checkbox" checked={!!q} onChange={(e) => set(r.key, e.target.checked ? {} : null)} />{r.label}</label>
              {q && (<>
                <select value={q.scope} onChange={(e) => set(r.key, { scope: e.target.value as TechReq["scope"] })} className="rounded-lg border-2 border-slate-200 px-2 py-1 text-xs"><option value="competition">Whole competition</option><option value="match">Every match</option></select>
                {q.scope === "competition" && <input type="number" min={1} max={20} value={q.count} onChange={(e) => set(r.key, { count: Math.max(1, Number(e.target.value) || 1) })} className={num} />}
              </>)}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-600">
        <label>Accredited umpires each association supplies <input type="number" min={0} max={50} value={value.umpires} onChange={(e) => onChange({ ...value, umpires: Math.max(0, Number(e.target.value) || 0) })} className={`${num} ml-1`} /></label>
        <label>Technical officials each <input type="number" min={0} max={50} value={value.technical} onChange={(e) => onChange({ ...value, technical: Math.max(0, Number(e.target.value) || 0) })} className={`${num} ml-1`} /></label>
      </div>
    </div>
  );
}
