// Technical roles still to fill in competitions/tournaments the person's association takes part in, plus their own technical appointments.
"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Hand, ClipboardList } from "lucide-react";

interface Open { seasonCompetitionId: string; competitionName: string; roleKey: string; roleLabel: string; scope: "competition" | "match"; open: number; matches?: number; interested: boolean }
interface Appt { appointmentId: string; competitionName: string; roleLabel: string; status: string }

export default function OpenTechnical() {
  const [rows, setRows] = useState<Open[] | null>(null);
  const [appts, setAppts] = useState<Appt[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      fetch("/api/member/open-technical", { credentials: "include" }).catch(() => null),
      fetch("/api/member/my-technical-appointments", { credentials: "include" }).catch(() => null),
    ]);
    setRows(a?.ok ? (await a.json()).positions ?? [] : []);
    setAppts(b?.ok ? (await b.json()).appointments ?? [] : []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const key = (p: Open) => `${p.seasonCompetitionId}|${p.roleKey}`;
  const toggle = async (p: Open) => {
    if (p.interested && !(await askConfirm("Withdraw your offer to do this role?"))) return;
    setBusy(key(p));
    try {
      const r = p.interested
        ? await fetch(`/api/member/open-technical?seasonCompetitionId=${encodeURIComponent(p.seasonCompetitionId)}&roleKey=${encodeURIComponent(p.roleKey)}`, { method: "DELETE", credentials: "include" })
        : await fetch("/api/member/open-technical", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seasonCompetitionId: p.seasonCompetitionId, roleKey: p.roleKey }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Failed");
      toast.success(p.interested ? "Withdrawn" : "Thanks, the coordinator has been told you can do this");
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(null); }
  };

  const reply = async (a: Appt, allocationStatus: "accepted" | "declined") => {
    if (allocationStatus === "declined" && !(await askConfirm("Decline this appointment?"))) return;
    setBusy(a.appointmentId);
    try {
      const r = await fetch("/api/member/my-technical-appointments", { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ appointmentId: a.appointmentId, allocationStatus }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Failed");
      toast.success(allocationStatus === "accepted" ? "Accepted" : "Declined, the coordinator has been told");
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(null); }
  };

  if ((!rows || rows.length === 0) && appts.length === 0) return null;
  return (
    <>
      {appts.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">Technical appointments</h2>
          {appts.map((a) => (
            <div key={a.appointmentId} className="flex flex-col gap-3 rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-base font-black text-slate-800"><ClipboardList size={16} />{a.roleLabel}</p>
                <p className="text-xs font-semibold text-slate-500">{a.competitionName} · {a.status}</p>
              </div>
              {a.status !== "declined" && (
                <div className="flex gap-2">
                  {a.status !== "accepted" && <button disabled={busy === a.appointmentId} onClick={() => void reply(a, "accepted")} className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-black text-white disabled:opacity-60">Accept</button>}
                  <button disabled={busy === a.appointmentId} onClick={() => void reply(a, "declined")} className="rounded-xl border-2 border-slate-200 px-4 py-2 text-xs font-black text-slate-600 disabled:opacity-60">Decline</button>
                </div>
              )}
            </div>
          ))}
        </section>
      )}
      {rows && rows.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">Technical positions that need officials</h2>
          {rows.map((p) => (
            <div key={key(p)} className="flex flex-col gap-3 rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-base font-black text-slate-800">{p.roleLabel}</p>
                <p className="text-xs font-semibold text-slate-500">{p.competitionName} · {p.scope === "match" ? `${p.matches} upcoming ${p.matches === 1 ? "match needs" : "matches need"} one` : `${p.open} ${p.open === 1 ? "spot" : "spots"} open`}</p>
              </div>
              <button disabled={busy === key(p)} onClick={() => void toggle(p)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black disabled:opacity-60 ${p.interested ? "border-2 border-teal-200 bg-teal-50 text-teal-700" : "bg-teal-600 text-white hover:bg-teal-700"}`}>
                <Hand size={14} /> {p.interested ? "You said you can do this (withdraw)" : "I can do this"}
              </button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
