"use client";

import { askText } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

interface Note { creditNoteId: string; number: string; memberId: string; memberName: string; amountCents: number; remainingCents: number; reason: string; status: string; createdAt: string; paymentId: string | null }
const money = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const card = "rounded-2xl border-2 border-slate-100 bg-white p-5";
const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";
const labelCls = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-500";

export default function CreditNotesPanel({ base }: { base: string }) {
  const url = `${base}/credit-notes`;
  const [notes, setNotes] = useState<Note[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [f, setF] = useState({ memberId: "", amount: "", reason: "", paymentId: "" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { fetch(url, { credentials: "include" }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setNotes(d.notes ?? []); setLoaded(true); }).catch(() => setLoaded(true)); }, [url]);
  useEffect(load, [load]);

  async function post(body: unknown, ok: string) {
    setBusy(true);
    const r = await fetch(url, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as { error?: string } | null;
    setBusy(false);
    if (r?.ok) { toast.success(ok); load(); return true; }
    toast.error(d?.error ?? "That didn’t work"); return false;
  }
  async function issue(e: React.FormEvent) {
    e.preventDefault();
    if (await post({ action: "issue", memberId: f.memberId.trim(), amountCents: Math.round(Number(f.amount) * 100), reason: f.reason, ...(f.paymentId.trim() ? { paymentId: f.paymentId.trim() } : {}) }, "Credit note issued")) setF({ memberId: "", amount: "", reason: "", paymentId: "" });
  }
  async function voidNote(n: Note) { const reason = (await askText(`Reason for voiding ${n.number}`)) ?? ""; if (reason.trim()) await post({ action: "void", creditNoteId: n.creditNoteId, reason }, "Voided"); }

  return (
    <div className="space-y-4">
      <form onSubmit={issue} className={`${card} grid gap-3 sm:grid-cols-4`}>
        <p className="text-sm font-semibold text-slate-600 sm:col-span-4">A credit note is money you owe a member (an overcharge or a cancelled fee). It is taken off their next unpaid fees from you automatically.</p>
        <div><label className={labelCls} htmlFor="cn-m">Member id</label><input id="cn-m" required className={inputCls} value={f.memberId} onChange={(e) => setF({ ...f, memberId: e.target.value })} /></div>
        <div><label className={labelCls} htmlFor="cn-a">Amount ($)</label><input id="cn-a" required type="number" step="0.01" min="0.01" className={inputCls} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
        <div className="sm:col-span-2"><label className={labelCls} htmlFor="cn-p">Payment it relates to (optional)</label><input id="cn-p" className={inputCls} value={f.paymentId} onChange={(e) => setF({ ...f, paymentId: e.target.value })} /></div>
        <div className="sm:col-span-3"><label className={labelCls} htmlFor="cn-r">Reason</label><input id="cn-r" required maxLength={300} className={inputCls} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></div>
        <button type="submit" disabled={busy} className="self-end rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Issue credit note</button>
      </form>
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-sm"><thead><tr className="text-left text-xs font-black uppercase text-slate-500"><th scope="col">Number</th><th scope="col">Member</th><th scope="col">Reason</th><th scope="col" className="text-right">Amount</th><th scope="col" className="text-right">Left</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{notes.map((n) => (
            <tr key={n.creditNoteId} className="border-t border-slate-100"><td className="py-1.5 font-mono text-xs">{n.number}</td><td>{n.memberName}</td><td>{n.reason}</td><td className="text-right">{money(n.amountCents)}</td><td className="text-right">{money(n.remainingCents)}</td><td>{n.status}</td>
              <td className="text-right">{n.status === "open" && n.remainingCents === n.amountCents && <button type="button" onClick={() => voidNote(n)} className="text-xs font-black uppercase text-red-700 underline">Void</button>}</td></tr>))}
            {!loaded ? <tr><td colSpan={7} role="status" className="py-3 text-center font-semibold text-slate-500">Loading…</td></tr> : notes.length === 0 && <tr><td colSpan={7} className="py-3 text-center font-semibold text-slate-500">No credit notes yet.</td></tr>}</tbody></table>
      </div>
    </div>
  );
}
