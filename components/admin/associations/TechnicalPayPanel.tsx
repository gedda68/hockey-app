// What each technical role is paid per match, by technical level. A row for level "any" covers people without a matching level.
"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

interface Role { key: string; label: string }
interface Rate { roleKey: string; qualificationTier: string; amountCents: number }

export default function TechnicalPayPanel({ associationId }: { associationId: string }) {
  const url = `/api/admin/associations/${encodeURIComponent(associationId)}/technical-pay-schedule`;
  const [roles, setRoles] = useState<Role[]>([]);
  const [levels, setLevels] = useState<string[]>([]);
  const [rates, setRates] = useState<Rate[] | null>(null);
  const [compRates, setCompRates] = useState<Rate[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(url, { credentials: "include" }).catch(() => null);
    if (!r?.ok) { setRates([]); return; }
    const j = await r.json();
    setRoles(j.roles ?? []); setLevels(["any", ...((j.levels ?? []) as { label: string }[]).map((l) => l.label)]); setRates(j.rates ?? []); setCompRates(j.competitionRates ?? []);
  }, [url]);
  useEffect(() => { void load(); }, [load]);

  const get = (roleKey: string, tier: string, list: Rate[] | null = rates) => list?.find((r) => r.roleKey === roleKey && r.qualificationTier === tier);
  const set = (roleKey: string, tier: string, dollars: string, setList: typeof setRates = setRates) =>
    setList((cur) => {
      const rest = (cur ?? []).filter((r) => !(r.roleKey === roleKey && r.qualificationTier === tier));
      const n = Number(dollars);
      return dollars.trim() === "" || !Number.isFinite(n) ? rest : [...rest, { roleKey, qualificationTier: tier, amountCents: Math.round(n * 100) }];
    });

  const save = async () => {
    setBusy(true);
    try {
      const r = await fetch(url, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rates, competitionRates: compRates }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Failed");
      toast.success("Pay rates saved");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  };

  if (!rates) return null;
  return (
    <section className="space-y-3 rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
      <h2 className="text-sm font-black text-slate-800">Technical official pay per match</h2>
      <p className="text-xs font-semibold text-slate-500">Dollars per match for each role and level. A technical official is paid at the level their verified, in-date technical credential earns, never higher. Leave blank for unpaid.</p>
      <div className="overflow-x-auto">
        <table className="text-sm">
          <thead><tr><th className="p-2 text-left text-xs font-black uppercase text-slate-400">Role</th>{levels.map((l) => <th key={l} className="p-2 text-left text-xs font-black uppercase text-slate-400">{l}</th>)}</tr></thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.key}>
                <td className="p-2 font-semibold text-slate-700">{r.label}</td>
                {levels.map((l) => (
                  <td key={l} className="p-1"><input type="number" min={0} step="0.01" aria-label={`${r.label} ${l}`} value={get(r.key, l) ? get(r.key, l)!.amountCents / 100 : ""} onChange={(e) => set(r.key, l, e.target.value)} className="w-24 rounded-lg border-2 border-slate-200 px-2 py-1 text-sm" /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 className="pt-2 text-xs font-black uppercase tracking-widest text-slate-400">Competition-wide roles, fee for the season</h3>
      <p className="text-xs font-semibold text-slate-500">Paid once for the season to someone appointed to a competition-wide role (for example Competition Director), by level. Tournaments use the tournament&apos;s standard daily fee instead.</p>
      <div className="overflow-x-auto">
        <table className="text-sm">
          <thead><tr><th className="p-2 text-left text-xs font-black uppercase text-slate-400">Role</th>{levels.map((l) => <th key={l} className="p-2 text-left text-xs font-black uppercase text-slate-400">{l}</th>)}</tr></thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.key}>
                <td className="p-2 font-semibold text-slate-700">{r.label}</td>
                {levels.map((l) => (
                  <td key={l} className="p-1"><input type="number" min={0} step="0.01" aria-label={`${r.label} ${l} season fee`} value={get(r.key, l, compRates) ? get(r.key, l, compRates)!.amountCents / 100 : ""} onChange={(e) => set(r.key, l, e.target.value, setCompRates as never)} className="w-24 rounded-lg border-2 border-slate-200 px-2 py-1 text-sm" /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button disabled={busy} onClick={() => void save()} className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-black text-white disabled:opacity-60">Save pay rates</button>
    </section>
  );
}
