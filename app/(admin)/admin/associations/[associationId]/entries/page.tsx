"use client";

// Run team entries for the association's competitions: open or close entries with a closing date and entry fee, then
// approve, decline or waitlist each club's entry. Approving places the team in its division and invoices the club.

import { askConfirm } from "@/lib/ui/dialogs";
import { use, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";

interface Win { status: string; opensAt: string | null; closesAt: string | null; entryFeeCents: number; note: string }
interface Comp { seasonCompetitionId: string; name: string; window: Win | null; entries: Record<string, number> }
interface Entry { entryId: string; seasonCompetitionId: string; clubName: string; teamName: string; divisionId: string; grade?: string; venue?: string; preferredTimes?: string; contactName?: string; contactEmail?: string; status: string; feeCents: number; decisionNote?: string }

const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";
const labelCls = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-500";
const money = (c: number) => (c ? `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2 })}` : "No fee");
const TONE: Record<string, string> = { submitted: "bg-sky-100 text-sky-800", approved: "bg-emerald-100 text-emerald-800", declined: "bg-red-100 text-red-800", waitlisted: "bg-amber-100 text-amber-800", withdrawn: "bg-slate-200 text-slate-600" };

async function call(url: string, init?: RequestInit) {
  const r = await fetch(url, { credentials: "include", headers: { "Content-Type": "application/json" }, ...init });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Failed");
  return d;
}

export default function EntriesPage({ params }: { params: Promise<{ associationId: string }> }) {
  const { associationId } = use(params);
  const base = `/api/admin/associations/${encodeURIComponent(associationId)}`;
  const [comps, setComps] = useState<Comp[] | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<{ id: string; opensAt: string; closesAt: string; fee: string; note: string } | null>(null);
  const [filter, setFilter] = useState("submitted");
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [picked, setPicked] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([call(`${base}/entry-windows`), call(`${base}/team-entries`)]);
      setComps(a.competitions ?? []); setEntries(b.entries ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't load"); setComps([]); }
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  const saveWindow = async (status: "open" | "closed") => {
    if (!edit) return;
    setBusy("window");
    try {
      await call(`${base}/entry-windows`, { method: "POST", body: JSON.stringify({ seasonCompetitionId: edit.id, opensAt: edit.opensAt || null, closesAt: edit.closesAt || null, entryFeeCents: Math.round(Number(edit.fee || 0) * 100), note: edit.note, status }) });
      toast.success(status === "open" ? "Entries are open" : "Entries are closed");
      setEdit(null); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(""); }
  };

  const decide = async (e: Entry, decision: "approve" | "decline" | "waitlist") => {
    setBusy(e.entryId);
    try {
      const r = await call(`${base}/team-entries`, { method: "PATCH", body: JSON.stringify({ entryId: e.entryId, decision, note: reason[e.entryId] ?? "" }) });
      toast.success(decision === "approve" ? (r.invoiceId ? "Approved, placed and invoiced" : "Approved and placed") : decision === "decline" ? "Declined" : "Waitlisted");
      await load();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Failed"); } finally { setBusy(""); }
  };

  const bulk = async (decision: "approve" | "decline" | "waitlist") => {
    if (!picked.length) return;
    if (decision !== "approve" && !(reason.bulk ?? "").trim()) { toast.error("Add a reason first"); return; }
    if (!(await askConfirm(`${decision === "approve" ? "Approve" : decision === "decline" ? "Decline" : "Waitlist"} ${picked.length} entries?${decision === "approve" ? " Each team is placed and its club invoiced." : ""}`))) return;
    setBusy("bulk");
    try {
      const r = await call(`${base}/team-entries`, { method: "PATCH", body: JSON.stringify({ entryIds: picked, decision, note: reason.bulk ?? "" }) });
      toast.success(`${r.done} done${r.failed ? `, ${r.failed} couldn't be changed` : ""}`);
      setPicked([]); await load();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Failed"); } finally { setBusy(""); }
  };
  const pending = (e: Entry) => ["submitted", "waitlisted"].includes(e.status);
  const nameOf = (id: string) => comps?.find((c) => c.seasonCompetitionId === id)?.name ?? id;
  const shown = entries.filter((e) => !filter || e.status === filter);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <PageHeader eyebrow="Competition" title="Team entries" subtitle="Open entries for a competition, then approve, decline or waitlist each club's teams. Approving places the team in its division and invoices the club." />
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
      {comps === null ? <div className="flex justify-center py-12"><Loader2 className="animate-spin text-slate-400" /></div> : (
        <>
          <section aria-label="Entry windows" className="space-y-2">
            <h2 className="text-sm font-black uppercase text-slate-500">Competitions</h2>
            {comps.length === 0 ? <p className="rounded-2xl bg-slate-50 p-5 text-sm font-semibold text-slate-600">No season competitions yet. Set one up first.</p> : (
              <ul className="space-y-2">
                {comps.map((c) => (
                  <li key={c.seasonCompetitionId} className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-slate-100 bg-white p-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-black text-slate-800">{c.name}</p>
                      <p className="text-xs font-semibold text-slate-500">{c.window ? `Entries ${c.window.status}${c.window.closesAt ? `, closing ${c.window.closesAt}` : ""} · ${money(c.window.entryFeeCents)}` : "Entries not opened"} · {c.entries.submitted ?? 0} to review, {c.entries.approved ?? 0} approved, {c.entries.waitlisted ?? 0} waitlisted</p>
                    </div>
                    <button type="button" onClick={() => setEdit({ id: c.seasonCompetitionId, opensAt: c.window?.opensAt ?? "", closesAt: c.window?.closesAt ?? "", fee: c.window ? String(c.window.entryFeeCents / 100) : "", note: c.window?.note ?? "" })} className="rounded-xl border-2 border-slate-200 px-4 py-2 text-sm font-black text-slate-700">{c.window ? "Change" : "Open entries"}</button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {edit && (
            <section aria-label="Entry window" className="space-y-4 rounded-2xl border-2 border-teal-200 bg-white p-5">
              <h2 className="font-black text-slate-800">{nameOf(edit.id)}</h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <div><label className={labelCls} htmlFor="ew-open">Opens (optional)</label><input id="ew-open" type="date" className={inputCls} value={edit.opensAt} onChange={(e) => setEdit({ ...edit, opensAt: e.target.value })} /></div>
                <div><label className={labelCls} htmlFor="ew-close">Closes</label><input id="ew-close" type="date" className={inputCls} value={edit.closesAt} onChange={(e) => setEdit({ ...edit, closesAt: e.target.value })} /></div>
                <div><label className={labelCls} htmlFor="ew-fee">Entry fee per team ($)</label><input id="ew-fee" type="number" min={0} step="0.01" className={inputCls} value={edit.fee} onChange={(e) => setEdit({ ...edit, fee: e.target.value })} /></div>
                <div className="sm:col-span-3"><label className={labelCls} htmlFor="ew-note">Message to clubs (optional)</label><input id="ew-note" className={inputCls} maxLength={500} value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></div>
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={busy === "window"} onClick={() => saveWindow("open")} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-5 py-2.5 text-sm font-black text-white disabled:opacity-50">Save and open</button>
                <button type="button" disabled={busy === "window"} onClick={() => saveWindow("closed")} className="rounded-xl border-2 border-slate-200 px-5 py-2.5 text-sm font-black text-slate-700">Save and close</button>
                <button type="button" onClick={() => setEdit(null)} className="px-3 text-sm font-black text-slate-500">Cancel</button>
              </div>
            </section>
          )}

          <section aria-label="Entries" className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-sm font-black uppercase text-slate-500">Entries</h2>
              <select aria-label="Show entries" value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded-xl border-2 border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold">
                <option value="submitted">To review</option><option value="waitlisted">Waitlisted</option><option value="approved">Approved</option><option value="declined">Declined</option><option value="">All</option>
              </select>
            </div>
            {shown.some(pending) && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-50 p-3">
                <label className="flex items-center gap-2 text-sm font-black text-slate-700">
                  <input type="checkbox" checked={picked.length > 0 && shown.filter(pending).every((e) => picked.includes(e.entryId))} onChange={(ev) => setPicked(ev.target.checked ? shown.filter(pending).map((e) => e.entryId) : [])} /> Select all
                </label>
                <span className="text-xs font-semibold text-slate-500">{picked.length} selected</span>
                <input aria-label="Reason for selected entries" className={`${inputCls} max-w-xs`} placeholder="Reason (to decline or waitlist)" value={reason.bulk ?? ""} onChange={(ev) => setReason({ ...reason, bulk: ev.target.value })} />
                <button type="button" disabled={!picked.length || busy === "bulk"} onClick={() => bulk("approve")} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-black text-white disabled:opacity-40">Approve selected</button>
                <button type="button" disabled={!picked.length || busy === "bulk"} onClick={() => bulk("waitlist")} className="rounded-xl border-2 border-amber-300 px-4 py-2 text-sm font-black text-amber-800 disabled:opacity-40">Waitlist selected</button>
                <button type="button" disabled={!picked.length || busy === "bulk"} onClick={() => bulk("decline")} className="rounded-xl border-2 border-red-300 px-4 py-2 text-sm font-black text-red-800 disabled:opacity-40">Decline selected</button>
              </div>
            )}
            {shown.length === 0 ? <p className="rounded-2xl bg-slate-50 p-5 text-sm font-semibold text-slate-600">Nothing here.</p> : (
              <ul className="space-y-2">
                {shown.map((e) => (
                  <li key={e.entryId} className="space-y-3 rounded-2xl border-2 border-slate-100 bg-white p-4">
                    <div className="flex flex-wrap items-start gap-3">
                      {pending(e) && <input type="checkbox" aria-label={`Select ${e.teamName}`} className="mt-1" checked={picked.includes(e.entryId)} onChange={(ev) => setPicked(ev.target.checked ? [...picked, e.entryId] : picked.filter((x) => x !== e.entryId))} />}
                      <div className="min-w-0 flex-1">
                        <p className="font-black text-slate-800">{e.clubName}: {e.teamName}</p>
                        <p className="text-xs font-semibold text-slate-500">{nameOf(e.seasonCompetitionId)} · Division {e.divisionId}{e.grade ? ` · ${e.grade}` : ""}{e.venue ? ` · ${e.venue}` : ""}{e.preferredTimes ? ` · ${e.preferredTimes}` : ""}</p>
                        <p className="text-xs font-semibold text-slate-500">Contact {e.contactName}{e.contactEmail ? `, ${e.contactEmail}` : ""} · {money(e.feeCents)}</p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-black capitalize ${TONE[e.status] ?? "bg-slate-100 text-slate-700"}`}>{e.status}</span>
                    </div>
                    {["submitted", "waitlisted", "declined"].includes(e.status) && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input aria-label={`Reason for ${e.teamName}`} className={`${inputCls} max-w-xs`} placeholder="Reason (needed to decline or waitlist)" value={reason[e.entryId] ?? ""} onChange={(ev) => setReason({ ...reason, [e.entryId]: ev.target.value })} />
                        <button type="button" disabled={busy === e.entryId} onClick={() => decide(e, "approve")} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-black text-white disabled:opacity-50">Approve</button>
                        <button type="button" disabled={busy === e.entryId || !reason[e.entryId]?.trim()} onClick={() => decide(e, "waitlist")} className="rounded-xl border-2 border-amber-300 px-4 py-2 text-sm font-black text-amber-800 disabled:opacity-40">Waitlist</button>
                        <button type="button" disabled={busy === e.entryId || !reason[e.entryId]?.trim()} onClick={() => decide(e, "decline")} className="rounded-xl border-2 border-red-300 px-4 py-2 text-sm font-black text-red-800 disabled:opacity-40">Decline</button>
                      </div>
                    )}
                    {e.decisionNote && <p className="text-xs font-semibold text-slate-500">Note: {e.decisionNote}</p>}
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
