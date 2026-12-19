"use client";

// A club enters its teams in an association's competition: pick the competition, team and division, say where and when
// you'd like to play, name a contact and accept the entry fee. The association approves, declines or waitlists.

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";

interface Open { seasonCompetitionId: string; name: string; closesAt: string | null; entryFeeCents: number; note: string; divisions: { divisionId: string; name: string }[] }
interface Entry { entryId: string; seasonCompetitionId: string; teamName: string; divisionId: string; status: string; waitlistPosition?: number | null; feeCents: number; decisionNote?: string; submittedAt: string }
interface Data { open: Open[]; teams: { teamId: string; name: string }[]; entries: Entry[] }

const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";
const labelCls = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-500";
const money = (c: number) => (c ? `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2 })}` : "No fee");
const TONE: Record<string, string> = { submitted: "bg-sky-100 text-sky-800", approved: "bg-emerald-100 text-emerald-800", declined: "bg-red-100 text-red-800", waitlisted: "bg-amber-100 text-amber-800", withdrawn: "bg-slate-200 text-slate-600" };
const blank = { teamId: "", divisionId: "", grade: "", venue: "", preferredTimes: "", unavailable: "", contactName: "", contactEmail: "", contactPhone: "", feeAcknowledged: false };

export default function TeamEntriesPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState("");
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/team-entries", { credentials: "include" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't load");
      setData(d);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't load"); setData({ open: [], teams: [], entries: [] }); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const comp = data?.open.find((o) => o.seasonCompetitionId === openId);
  const nameOf = (id: string) => data?.open.find((o) => o.seasonCompetitionId === id)?.name ?? id;

  const submit = async () => {
    setBusy(true);
    try {
      const body = { seasonCompetitionId: openId, ...f, unavailableDates: f.unavailable.split(/[\s,]+/).filter(Boolean) };
      const r = await fetch("/api/admin/team-entries", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't send the entry");
      toast.success("Entry sent to the association");
      setF({ ...blank, contactName: f.contactName, contactEmail: f.contactEmail, contactPhone: f.contactPhone }); setOpenId("");
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't send the entry"); } finally { setBusy(false); }
  };

  const withdraw = async (id: string) => {
    if (!(await askConfirm("Withdraw this entry? The association will be told."))) return;
    try {
      const r = await fetch(`/api/admin/team-entries?entryId=${encodeURIComponent(id)}`, { method: "DELETE", credentials: "include" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't withdraw");
      toast.success("Entry withdrawn");
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't withdraw"); }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <PageHeader eyebrow="Competition" title="Team entries" subtitle="Enter your teams in your association's competitions. The association approves each entry and invoices the entry fee." />
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
      {data === null ? <div className="flex justify-center py-12"><Loader2 className="animate-spin text-slate-400" /></div> : (
        <>
          <section aria-label="Open for entries" className="space-y-3">
            <h2 className="text-sm font-black uppercase text-slate-500">Open for entries</h2>
            {data.open.length === 0 ? <p className="rounded-2xl bg-slate-50 p-5 text-sm font-semibold text-slate-600">Nothing is open for entries right now. Your association will tell you when entries open.</p> : (
              <ul className="space-y-2">
                {data.open.map((o) => (
                  <li key={o.seasonCompetitionId} className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-slate-100 bg-white p-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-black text-slate-800">{o.name}</p>
                      <p className="text-xs font-semibold text-slate-500">{o.closesAt ? `Entries close ${o.closesAt}` : "No closing date"} · Entry fee {money(o.entryFeeCents)} per team{o.note ? ` · ${o.note}` : ""}</p>
                    </div>
                    <button type="button" onClick={() => setOpenId(openId === o.seasonCompetitionId ? "" : o.seasonCompetitionId)} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2 text-sm font-black text-white">{openId === o.seasonCompetitionId ? "Cancel" : "Enter a team"}</button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {comp && (
            <section aria-label={`Enter a team in ${comp.name}`} className="space-y-4 rounded-2xl border-2 border-teal-200 bg-white p-5">
              <h2 className="font-black text-slate-800">Enter a team in {comp.name}</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div><label className={labelCls} htmlFor="te-team">Team</label>
                  <select id="te-team" className={inputCls} value={f.teamId} onChange={(e) => setF({ ...f, teamId: e.target.value })}><option value="">Choose a team…</option>{data.teams.map((t) => <option key={t.teamId} value={t.teamId}>{t.name}</option>)}</select></div>
                <div><label className={labelCls} htmlFor="te-div">Division</label>
                  <select id="te-div" className={inputCls} value={f.divisionId} onChange={(e) => setF({ ...f, divisionId: e.target.value })}><option value="">Choose a division…</option>{comp.divisions.map((d) => <option key={d.divisionId} value={d.divisionId}>{d.name}</option>)}</select></div>
                <div><label className={labelCls} htmlFor="te-grade">Grade (optional)</label><input id="te-grade" className={inputCls} maxLength={60} value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value })} /></div>
                <div><label className={labelCls} htmlFor="te-venue">Home venue</label><input id="te-venue" className={inputCls} maxLength={120} value={f.venue} onChange={(e) => setF({ ...f, venue: e.target.value })} /></div>
                <div className="sm:col-span-2"><label className={labelCls} htmlFor="te-times">Preferred days and times</label><input id="te-times" className={inputCls} maxLength={300} value={f.preferredTimes} onChange={(e) => setF({ ...f, preferredTimes: e.target.value })} placeholder="e.g. Saturday mornings" /></div>
                <div className="sm:col-span-2"><label className={labelCls} htmlFor="te-away">Dates you can&apos;t play (optional)</label><input id="te-away" className={inputCls} value={f.unavailable} onChange={(e) => setF({ ...f, unavailable: e.target.value })} placeholder="2027-05-01, 2027-06-12" /></div>
                <div><label className={labelCls} htmlFor="te-cn">Team contact</label><input id="te-cn" className={inputCls} maxLength={120} value={f.contactName} onChange={(e) => setF({ ...f, contactName: e.target.value })} /></div>
                <div><label className={labelCls} htmlFor="te-ce">Contact email</label><input id="te-ce" type="email" className={inputCls} value={f.contactEmail} onChange={(e) => setF({ ...f, contactEmail: e.target.value })} /></div>
                <div><label className={labelCls} htmlFor="te-cp">Contact phone</label><input id="te-cp" className={inputCls} maxLength={40} value={f.contactPhone} onChange={(e) => setF({ ...f, contactPhone: e.target.value })} /></div>
              </div>
              <label className="flex items-start gap-2 text-sm font-semibold text-slate-700">
                <input type="checkbox" className="mt-1" checked={f.feeAcknowledged} onChange={(e) => setF({ ...f, feeAcknowledged: e.target.checked })} />
                <span>My club accepts the entry fee of {money(comp.entryFeeCents)} for this team. It is invoiced if the entry is approved.</span>
              </label>
              <button type="button" disabled={busy || !f.teamId || !f.divisionId || !f.contactName || !f.feeAcknowledged} onClick={submit} className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-frame,#06054e)] px-6 py-3 text-sm font-black text-white disabled:opacity-50">{busy && <Loader2 className="animate-spin" size={16} />} Send entry</button>
            </section>
          )}

          <section aria-label="Your entries" className="space-y-3">
            <h2 className="text-sm font-black uppercase text-slate-500">Your entries</h2>
            {data.entries.length === 0 ? <p className="rounded-2xl bg-slate-50 p-5 text-sm font-semibold text-slate-600">No entries yet.</p> : (
              <ul className="space-y-2">
                {data.entries.map((e) => (
                  <li key={e.entryId} className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-slate-100 bg-white p-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-black text-slate-800">{e.teamName} <span className="font-semibold text-slate-500">in {nameOf(e.seasonCompetitionId)}</span></p>
                      <p className="text-xs font-semibold text-slate-500">{money(e.feeCents)}{e.decisionNote ? ` · ${e.decisionNote}` : ""}</p>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-black capitalize ${TONE[e.status] ?? "bg-slate-100 text-slate-700"}`}>{e.status === "waitlisted" && e.waitlistPosition ? `waitlisted: ${e.waitlistPosition}${["th","st","nd","rd"][(e.waitlistPosition % 100 > 10 && e.waitlistPosition % 100 < 14) ? 0 : Math.min(e.waitlistPosition % 10, 4) % 4]} in line` : e.status}</span>
                    {["submitted", "waitlisted", "declined"].includes(e.status) && <button type="button" onClick={() => withdraw(e.entryId)} className="rounded-xl border-2 border-slate-200 px-3 py-1.5 text-xs font-black text-slate-700">Withdraw</button>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
