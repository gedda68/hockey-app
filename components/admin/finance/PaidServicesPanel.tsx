"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { SERVICE_KINDS } from "@/lib/payments/paidServices";

interface Line { serviceLineId: string; payeePersonId: string; payeeName: string | null; kind: string; description: string; amountCents: number; serviceDate: string; status: string }
const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const inputCls = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold";
const labelCls = "mb-1 block text-xs font-black uppercase text-slate-500";

/** Pay people for work that isn't a match. They see it on their own My pay page, whichever club or association pays. */
export default function PaidServicesPanel({ base }: { base: string }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ payeePersonId: "", kind: "coaching", description: "", amount: "", serviceDate: new Date().toISOString().slice(0, 10) });

  const load = useCallback(async () => {
    const r = await fetch(`${base}/paid-services`, { credentials: "include" });
    if (r.ok) setLines((await r.json()).lines ?? []);
  }, [base]);
  useEffect(() => { const t = setTimeout(() => void load(), 0); return () => clearTimeout(t); }, [load]);

  async function send(method: "POST" | "PATCH", body: unknown, ok: string) {
    setBusy(true);
    const r = await fetch(`${base}/paid-services`, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(d.error ?? "Failed"); return false; }
    toast.success(ok); await load(); return true;
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (await send("POST", { payeePersonId: f.payeePersonId, kind: f.kind, description: f.description, amountCents: Math.round(Number(f.amount) * 100), serviceDate: f.serviceDate }, "Recorded")) setF({ ...f, payeePersonId: "", description: "", amount: "" });
  }
  const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
  return (
    <div className="space-y-4">
      <form onSubmit={add} className={`${card} grid gap-3 sm:grid-cols-3`}>
        <p className="sm:col-span-3 text-sm font-semibold text-slate-600">Record work you owe someone for, other than umpiring. It appears on their My pay page, and when you mark it paid it goes into your expenses.</p>
        <div><label className={labelCls} htmlFor="ps-p">Member id</label><input id="ps-p" required className={inputCls} value={f.payeePersonId} onChange={(e) => setF({ ...f, payeePersonId: e.target.value })} /></div>
        <div><label className={labelCls} htmlFor="ps-k">Type</label><select id="ps-k" className={inputCls} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{SERVICE_KINDS.map((k) => <option key={k}>{k}</option>)}</select></div>
        <div><label className={labelCls} htmlFor="ps-d">Date of the work</label><input id="ps-d" type="date" required className={inputCls} value={f.serviceDate} onChange={(e) => setF({ ...f, serviceDate: e.target.value })} /></div>
        <div className="sm:col-span-2"><label className={labelCls} htmlFor="ps-x">What for</label><input id="ps-x" required className={inputCls} placeholder="e.g. Under 12s coaching, term 4" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
        <div><label className={labelCls} htmlFor="ps-a">Amount ($)</label><input id="ps-a" required inputMode="decimal" className={inputCls} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
        <div className="sm:col-span-3"><button type="submit" disabled={busy} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Record</button></div>
      </form>
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-sm"><thead><tr className="text-left text-xs font-black uppercase text-slate-500"><th scope="col">Who</th><th scope="col">Work</th><th scope="col">Date</th><th scope="col">Status</th><th scope="col" className="text-right">Amount</th><th scope="col"><span className="sr-only">Action</span></th></tr></thead>
          <tbody>{lines.map((l) => (
            <tr key={l.serviceLineId} className="border-t border-slate-100">
              <td className="py-1.5 font-bold">{l.payeeName ?? l.payeePersonId}</td><td>{l.kind}: {l.description}</td><td>{l.serviceDate}</td><td className="capitalize">{l.status}</td><td className="text-right font-bold">{money(l.amountCents)}</td>
              <td className="space-x-2 text-right">
                {l.status === "pending" && <button type="button" disabled={busy} className="text-xs font-black uppercase underline" onClick={() => void send("PATCH", { serviceLineId: l.serviceLineId, status: "approved" }, "Approved")}>Approve</button>}
                {l.status === "approved" && <button type="button" disabled={busy} className="text-xs font-black uppercase underline" onClick={() => void send("PATCH", { serviceLineId: l.serviceLineId, status: "paid" }, "Marked paid")}>Mark paid</button>}
                {(l.status === "pending" || l.status === "approved") && <button type="button" disabled={busy} className="text-xs font-black uppercase text-red-700 underline" onClick={() => void send("PATCH", { serviceLineId: l.serviceLineId, status: "cancelled" }, "Cancelled")}>Cancel</button>}
              </td></tr>))}
            {lines.length === 0 && <tr><td colSpan={6} className="py-3 text-center font-semibold text-slate-500">Nothing recorded yet.</td></tr>}</tbody></table>
      </div>
    </div>
  );
}
