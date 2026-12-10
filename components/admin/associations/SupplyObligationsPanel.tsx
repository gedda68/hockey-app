// What each participating association must supply (accredited umpires and technical officials), who is short, and the penalties.
"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

interface Row { associationId: string; name: string; required: { umpires: number; technical: number }; supplied: { umpires: number; technical: number }; shortUmpires: number; shortTechnical: number; met: boolean }
interface Dec { outcome: string; reason: string; attendees: string; unit?: string; length?: number; fineCents?: number; teamId?: string; points?: number }
interface Pen { penaltyId: string; associationId: string; kind: string; reason: string; amountCents?: number; teamId?: string; points?: number; status: string; decision?: Dec }
interface Sus { suspensionId: string; teamId: string; unit: string; length: number; startsAt: string; reason: string }
interface Data { tournament?: boolean; requirements: { umpires: number; technical: number }; associations: Row[]; penalties: Pen[]; teams: { teamId: string; name: string }[]; suspensions: Sus[] }

const KIND: Record<string, string> = { fine: "Fine", team_suspension: "Team suspension", points_deduction: "Points deduction" };
const OUTCOME: Record<string, string> = { no_further_action: "No further action", suspension: "Suspension", fine: "Fine", suspension_and_fine: "Suspension and fine", points_deduction: "Points deduction" };
interface DForm { penaltyId: string; outcome: string; reason: string; attendees: string; meetingAt: string; teamId: string; unit: string; length: string; goals: string; dollars: string; points: string }
const field = "rounded-lg border-2 border-slate-200 px-2 py-1 text-xs";

export default function SupplyObligationsPanel({ seasonCompetitionId, canEdit = true }: { seasonCompetitionId: string; canEdit?: boolean }) {
  const url = `/api/admin/season-competitions/${encodeURIComponent(seasonCompetitionId)}/supply`;
  const [d, setD] = useState<Data | null>(null);
  const [u, setU] = useState("0");
  const [t, setT] = useState("0");
  const [busy, setBusy] = useState(false);
  const [dform, setDform] = useState<DForm | null>(null);
  const [form, setForm] = useState<{ associationId: string; kind: string; reason: string; dollars: string; teamId: string; points: string } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(url, { credentials: "include" }).catch(() => null);
    if (!r?.ok) return;
    const j = (await r.json()) as Data;
    setD(j); setU(String(j.requirements.umpires)); setT(String(j.requirements.technical));
  }, [url]);
  useEffect(() => { void load(); }, [load]);

  const send = async (method: string, body: unknown, ok: string) => {
    setBusy(true);
    try {
      const r = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Failed");
      toast.success(ok); await load(); return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); return false; } finally { setBusy(false); }
  };

  if (!d) return null;
  const name = (id: string) => d.associations.find((a) => a.associationId === id)?.name ?? id;
  const team = (id?: string) => d.teams.find((x) => x.teamId === id)?.name ?? id ?? "";
  const describe = (p: Pen) => p.kind === "fine" ? `$${((p.amountCents ?? 0) / 100).toFixed(2)}` : p.kind === "points_deduction" ? `${p.points} points off ${team(p.teamId)}` : `${team(p.teamId)} suspended`;

  return (
    <section className="space-y-4 rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
      <h2 className="text-sm font-black text-slate-800">Officials each association must supply</h2>
      <p className="text-xs font-semibold text-slate-500">Each participating association supplies suitably accredited umpires and technical officials. A shortfall can lead to a fine, a team suspension or points off the ladder.</p>
      <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-600">
        <label>Umpires each <input type="number" min={0} max={50} disabled={!canEdit} value={u} onChange={(e) => setU(e.target.value)} className={`${field} ml-1 w-16`} /></label>
        <label>Technical officials each <input type="number" min={0} max={50} disabled={!canEdit} value={t} onChange={(e) => setT(e.target.value)} className={`${field} ml-1 w-16`} /></label>
        {canEdit && <button disabled={busy} onClick={() => void send("PUT", { umpires: Number(u), technical: Number(t) }, "Saved")} className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-black text-white disabled:opacity-60">Save</button>}
      </div>
      <div className="space-y-2">
        {d.associations.map((a) => (
          <div key={a.associationId} className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3 text-xs font-semibold text-slate-700">
            <span className="min-w-40 flex-1 font-black">{a.name}</span>
            <span>Umpires {a.supplied.umpires}/{a.required.umpires}</span>
            <span>Technical {a.supplied.technical}/{a.required.technical}</span>
            <span className={a.met ? "font-black text-teal-700" : "font-black text-amber-700"}>{a.met ? "Met" : `Short ${a.shortUmpires + a.shortTechnical}`}</span>
            {canEdit && !a.met && <button className="text-teal-700 underline" onClick={() => setForm({ associationId: a.associationId, kind: "fine", reason: "", dollars: "", teamId: "", points: "" })}>Propose penalty</button>}
          </div>
        ))}
      </div>
      {form && (
        <div className="space-y-2 rounded-xl border-2 border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-black text-slate-800">Penalty for {name(form.associationId)}</p>
          <div className="flex flex-wrap gap-2">
            <select className={field} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}><option value="fine">Fine</option><option value="team_suspension">Team suspension</option>{!d.tournament && <option value="points_deduction">Points deduction</option>}</select>
            {form.kind === "fine" && <input className={`${field} w-24`} type="number" min={0} step="0.01" placeholder="$" value={form.dollars} onChange={(e) => setForm({ ...form, dollars: e.target.value })} />}
            {form.kind !== "fine" && <select className={field} value={form.teamId} onChange={(e) => setForm({ ...form, teamId: e.target.value })}><option value="">Team…</option>{d.teams.map((x) => <option key={x.teamId} value={x.teamId}>{x.name}</option>)}</select>}
            {form.kind === "points_deduction" && <input className={`${field} w-20`} type="number" min={1} max={100} placeholder="Points" value={form.points} onChange={(e) => setForm({ ...form, points: e.target.value })} />}
          </div>
          <input className={`${field} w-full`} placeholder="Reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          <div className="flex gap-2">
            <button disabled={busy} className="rounded-lg bg-teal-600 px-3 py-1 text-xs font-black text-white disabled:opacity-60" onClick={async () => { if (await send("POST", { associationId: form.associationId, kind: form.kind, reason: form.reason, amountCents: Math.round(Number(form.dollars) * 100), teamId: form.teamId, points: Number(form.points) }, "Penalty proposed")) setForm(null); }}>Propose</button>
            <button className="text-xs font-bold text-slate-500" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </div>
      )}
      {dform && (
        <div className="space-y-2 rounded-xl border-2 border-teal-200 bg-teal-50 p-3">
          <p className="text-xs font-black text-slate-800">Decision of the panel</p>
          <p className="text-xs font-semibold text-slate-500">Nothing is enforced until a decision is recorded. Record the outcome of the meeting, who decided, and why.</p>
          <div className="flex flex-wrap gap-2">
            <select className={field} value={dform.outcome} onChange={(e) => setDform({ ...dform, outcome: e.target.value })}>{Object.entries(OUTCOME).filter(([k]) => !(d.tournament && k === "points_deduction")).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            {["suspension", "suspension_and_fine", "points_deduction"].includes(dform.outcome) && <select className={field} value={dform.teamId} onChange={(e) => setDform({ ...dform, teamId: e.target.value })}><option value="">Team…</option>{d.teams.map((x) => <option key={x.teamId} value={x.teamId}>{x.name}</option>)}</select>}
            {["suspension", "suspension_and_fine"].includes(dform.outcome) && (<><input aria-label="Length" className={`${field} w-16`} type="number" min={1} max={60} value={dform.length} onChange={(e) => setDform({ ...dform, length: e.target.value })} /><select className={field} value={dform.unit} onChange={(e) => setDform({ ...dform, unit: e.target.value })}><option value="games">games</option><option value="days">days</option></select><input aria-label="Goals conceded per forfeited match" title="Goals the team concedes in each forfeited match" className={`${field} w-28`} type="number" min={0} max={20} placeholder="Goals conceded" value={dform.goals} onChange={(e) => setDform({ ...dform, goals: e.target.value })} /></>)}
            {["fine", "suspension_and_fine"].includes(dform.outcome) && <input aria-label="Fine" className={`${field} w-24`} type="number" min={0} step="0.01" placeholder="Fine $" value={dform.dollars} onChange={(e) => setDform({ ...dform, dollars: e.target.value })} />}
            {dform.outcome === "points_deduction" && <input aria-label="Points" className={`${field} w-20`} type="number" min={1} max={100} placeholder="Points" value={dform.points} onChange={(e) => setDform({ ...dform, points: e.target.value })} />}
            <input aria-label="Meeting time" className={field} type="datetime-local" value={dform.meetingAt} onChange={(e) => setDform({ ...dform, meetingAt: e.target.value })} />
          </div>
          <input className={`${field} w-full`} placeholder="Who decided (tournament director and others at the meeting)" value={dform.attendees} onChange={(e) => setDform({ ...dform, attendees: e.target.value })} />
          <input className={`${field} w-full`} placeholder="Reason for the decision" value={dform.reason} onChange={(e) => setDform({ ...dform, reason: e.target.value })} />
          <div className="flex gap-2">
            <button disabled={busy} className="rounded-lg bg-teal-600 px-3 py-1 text-xs font-black text-white disabled:opacity-60" onClick={async () => {
              if (dform.outcome !== "no_further_action" && !window.confirm("Record this decision? Suspensions, fines and points take effect straight away.")) return;
              if (await send("PATCH", { penaltyId: dform.penaltyId, outcome: dform.outcome, reason: dform.reason, attendees: dform.attendees, meetingAt: dform.meetingAt ? new Date(dform.meetingAt).toISOString() : undefined, teamId: dform.teamId, unit: dform.unit, length: Number(dform.length), goalsConceded: dform.goals === "" ? undefined : Number(dform.goals), fineCents: Math.round(Number(dform.dollars) * 100), points: Number(dform.points) }, "Decision recorded")) setDform(null);
            }}>Record</button>
            <button className="text-xs font-bold text-slate-500" onClick={() => setDform(null)}>Cancel</button>
          </div>
        </div>
      )}
      {d.suspensions.length > 0 && (<><h3 className="text-xs font-black uppercase tracking-widest text-slate-400">Suspensions in force</h3>{d.suspensions.map((x) => <p key={x.suspensionId} className="rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-800">{team(x.teamId)}: {x.length} {x.unit} from {new Date(x.startsAt).toLocaleDateString("en-AU")}. {x.reason}. Its matches in that time are recorded as forfeits.</p>)}</>)}
      {d.penalties.length > 0 && <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">Penalties</h3>}
      {d.penalties.map((p) => (
        <div key={p.penaltyId} className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3 text-xs font-semibold text-slate-700">
          <span className="font-black">{name(p.associationId)}</span><span>{KIND[p.kind] ?? p.kind}: {describe(p)}</span><span className="flex-1 text-slate-500">{p.reason}</span><span className="font-black">{p.status}</span>
          {p.decision && <span className="basis-full text-slate-500">{OUTCOME[p.decision.outcome] ?? p.decision.outcome}: {p.decision.reason} (decided by {p.decision.attendees})</span>}
          {canEdit && p.status === "proposed" && <button disabled={busy} className="rounded-lg bg-teal-600 px-3 py-1 font-black text-white" onClick={() => setDform({ penaltyId: p.penaltyId, outcome: "no_further_action", reason: "", attendees: "", meetingAt: new Date().toISOString().slice(0, 16), teamId: p.teamId ?? "", unit: "games", length: "1", goals: "", dollars: p.amountCents ? String(p.amountCents / 100) : "", points: p.points ? String(p.points) : "" })}>Record decision</button>}
        </div>
      ))}
    </section>
  );
}
