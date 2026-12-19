// Which technical roles a competition or tournament needs, who has been appointed from the pool of participating associations, and who is keen.
"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

interface Role { key: string; label: string }
interface Req { roleKey: string; scope: "competition" | "match"; count: number }
interface Pool { memberId: string; displayName: string; associationId: string; roleKeys: string[] }
interface Appt { appointmentId: string; roleKey: string; displayName: string; status: string }
interface Position { roleKey: string; required: number; filled: number; open: number }
interface Keen { roleKey: string; memberId: string; name: string }
interface Data { roles: Role[]; requirements: Req[]; pool: Pool[]; appointments: Appt[]; positions: Position[]; interest: Keen[]; matchPositions: { roleKey: string }[] }

export default function TechnicalPositionsPanel({ seasonCompetitionId, canEdit = true }: { seasonCompetitionId: string; canEdit?: boolean }) {
  const base = `/api/admin/season-competitions/${encodeURIComponent(seasonCompetitionId)}/technical`;
  const [d, setD] = useState<Data | null>(null);
  const [reqs, setReqs] = useState<Req[]>([]);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(base, { credentials: "include" }).catch(() => null);
    if (!r?.ok) return;
    const j = (await r.json()) as Data;
    setD(j); setReqs(j.requirements);
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  const send = async (init: RequestInit, url = base, ok = "Saved") => {
    setBusy(true);
    try {
      const r = await fetch(url, { credentials: "include", headers: { "Content-Type": "application/json" }, ...init });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Failed");
      toast.success(ok); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  };

  if (!d) return null;
  const label = (k: string) => d.roles.find((r) => r.key === k)?.label ?? k;
  const setReq = (k: string, patch: Partial<Req> | null) =>
    setReqs((cur) => patch === null ? cur.filter((r) => r.roleKey !== k) : cur.some((r) => r.roleKey === k) ? cur.map((r) => r.roleKey === k ? { ...r, ...patch } : r) : [...cur, { roleKey: k, scope: "competition", count: 1, ...patch }]);

  return (
    <section className="space-y-4 rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
      <h2 className="text-sm font-black text-slate-800">Technical roles needed</h2>
      <p className="text-xs font-semibold text-slate-500">Tick the roles this competition needs. Technical officials come from the participating associations.</p>
      <div className="space-y-2">
        {d.roles.map((r) => {
          const q = reqs.find((x) => x.roleKey === r.key);
          return (
            <div key={r.key} className="flex flex-wrap items-center gap-3 text-sm font-semibold text-slate-700">
              <label className="flex w-64 items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={!!q} onChange={(e) => setReq(r.key, e.target.checked ? {} : null)} />{r.label}</label>
              {q && (<>
                <select disabled={!canEdit} value={q.scope} onChange={(e) => setReq(r.key, { scope: e.target.value as Req["scope"] })} className="rounded-lg border-2 border-slate-200 px-2 py-1 text-xs">
                  <option value="competition">Whole competition</option><option value="match">Every match</option>
                </select>
                {q.scope === "competition" && <input disabled={!canEdit} type="number" min={1} max={20} value={q.count} onChange={(e) => setReq(r.key, { count: Math.max(1, Number(e.target.value) || 1) })} className="w-16 rounded-lg border-2 border-slate-200 px-2 py-1 text-xs" />}
              </>)}
            </div>
          );
        })}
      </div>
      {canEdit && <button disabled={busy} onClick={() => void send({ method: "PUT", body: JSON.stringify({ requirements: reqs }) })} className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-black text-white disabled:opacity-60">Save roles</button>}

      {d.positions.length > 0 && <h3 className="pt-2 text-xs font-black uppercase tracking-widest text-slate-400">Competition-wide appointments</h3>}
      {d.positions.map((p) => {
        const keen = d.interest.filter((i) => i.roleKey === p.roleKey);
        const people = d.pool.filter((x) => x.roleKeys.includes(p.roleKey));
        return (
          <div key={p.roleKey} className="space-y-1 rounded-xl bg-slate-50 p-3">
            <p className="text-sm font-black text-slate-800">{label(p.roleKey)} <span className="text-xs font-semibold text-slate-500">{p.filled} of {p.required} filled</span></p>
            {d.appointments.filter((a) => a.roleKey === p.roleKey && a.status !== "declined").map((a) => (
              <p key={a.appointmentId} className="flex items-center gap-2 text-xs font-semibold text-slate-600">{a.displayName} · {a.status}
                {canEdit && <button disabled={busy} className="text-red-600" onClick={async () => { if ((await askConfirm(`Remove ${a.displayName} as ${label(p.roleKey)}?`))) void send({ method: "DELETE" }, `${base}?appointmentId=${encodeURIComponent(a.appointmentId)}`, "Removed"); }}>Remove</button>}
              </p>
            ))}
            {keen.length > 0 && <p className="text-xs font-semibold text-teal-700">Keen: {keen.map((k) => k.name).join(", ")}</p>}
            {canEdit && p.open > 0 && (
              <div className="flex gap-2 pt-1">
                <select value={pick[p.roleKey] ?? ""} onChange={(e) => setPick({ ...pick, [p.roleKey]: e.target.value })} className="rounded-lg border-2 border-slate-200 px-2 py-1 text-xs">
                  <option value="">Choose from the pool…</option>
                  {people.map((x) => <option key={x.memberId} value={x.memberId}>{x.displayName}{keen.some((k) => k.memberId === x.memberId) ? " (keen)" : ""}</option>)}
                </select>
                <button disabled={busy || !pick[p.roleKey]} onClick={() => void send({ method: "POST", body: JSON.stringify({ roleKey: p.roleKey, memberId: pick[p.roleKey] }) }, base, "Appointed")} className="rounded-lg bg-teal-600 px-3 py-1 text-xs font-black text-white disabled:opacity-60">Appoint</button>
              </div>
            )}
          </div>
        );
      })}
      {reqs.some((r) => r.scope === "match") && <p className="text-xs font-semibold text-slate-500">{d.matchPositions.length} upcoming match roles still to fill, set them in the match list below.</p>}
    </section>
  );
}
