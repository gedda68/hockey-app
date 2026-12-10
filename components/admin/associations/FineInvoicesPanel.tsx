// Fines this association has issued (record payment or waive) and fines it has been billed (what it owes).
"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

interface Inv { invoiceId: string; direction: "issued" | "billed"; issuerName: string; billedName: string; amountCents: number; description: string; status: string; issuedAt: string; paidDate?: string; note?: string }
interface Totals { owedToUsCents: number; weOweCents: number; collectedCents: number; paidByUsCents: number; waivedCents: number }

const money = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const tone: Record<string, string> = { issued: "bg-amber-50 text-amber-700", paid: "bg-emerald-50 text-emerald-700", waived: "bg-slate-100 text-slate-600" };
const label: Record<string, string> = { issued: "Unpaid", paid: "Paid", waived: "Waived" };

export default function FineInvoicesPanel({ associationId, canEdit = true }: { associationId: string; canEdit?: boolean }) {
  const url = `/api/admin/finance/association/${encodeURIComponent(associationId)}/fines`;
  const [invoices, setInvoices] = useState<Inv[] | null>(null);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [view, setView] = useState<"outstanding" | "all">("outstanding");
  const [open, setOpen] = useState<{ id: string; action: "paid" | "waived" } | null>(null);
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(url, { credentials: "include" }).catch(() => null);
    if (!r?.ok) { setInvoices([]); return; }
    const j = await r.json();
    setInvoices(j.invoices ?? []); setTotals(j.totals ?? null);
  }, [url]);
  useEffect(() => { void load(); }, [load]);

  const submit = async () => {
    if (!open) return;
    setBusy(true);
    try {
      const r = await fetch(url, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invoiceId: open.id, action: open.action, paidDate: date || undefined, note: note || undefined }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error || "Could not save"); return; }
      toast.success(open.action === "paid" ? "Recorded as paid and booked" : "Fine waived");
      setOpen(null); setDate(""); setNote(""); await load();
    } finally { setBusy(false); }
  };

  const rows = (invoices ?? []).filter((i) => view === "all" || i.status === "issued");
  return (
    <section className="space-y-4">
      {totals && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["Owed to us", totals.owedToUsCents], ["We owe", totals.weOweCents], ["Collected", totals.collectedCents], ["Waived", totals.waivedCents]].map(([k, v]) => (
            <div key={String(k)} className="rounded-2xl border-2 border-slate-100 bg-white p-4">
              <p className="text-[10px] font-black uppercase tracking-wide text-slate-400">{k}</p>
              <p className="mt-1 text-xl font-black text-[var(--brand-ink,#06054e)]">{money(Number(v))}</p>
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        {(["outstanding", "all"] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} className={`rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide ${view === v ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-slate-100 text-slate-600"}`}>{v === "outstanding" ? "Outstanding" : "All fines"}</button>
        ))}
      </div>
      {invoices === null ? <p className="text-sm font-semibold text-slate-400">Loading…</p> : rows.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-sm font-semibold text-slate-400">{view === "outstanding" ? "No unpaid fines." : "No fines yet."}</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((i) => (
            <li key={i.invoiceId} className="rounded-2xl border-2 border-slate-100 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-black text-slate-800">{i.direction === "issued" ? `Billed to ${i.billedName}` : `From ${i.issuerName}`} · {money(i.amountCents)}</p>
                  <p className="text-xs font-semibold text-slate-500">{i.description}</p>
                  <p className="mt-1 text-[11px] font-semibold text-slate-400">Issued {i.issuedAt.slice(0, 10)}{i.paidDate ? ` · paid ${i.paidDate}` : ""}{i.status === "waived" && i.note ? ` · ${i.note}` : ""}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ${tone[i.status] ?? tone.issued}`}>{label[i.status] ?? i.status}</span>
                  {canEdit && i.direction === "issued" && i.status === "issued" && (
                    <>
                      <button onClick={() => { setOpen({ id: i.invoiceId, action: "paid" }); setNote(""); }} className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-black uppercase tracking-wide text-white">Mark paid</button>
                      <button onClick={() => { setOpen({ id: i.invoiceId, action: "waived" }); setNote(""); }} className="rounded-xl bg-slate-200 px-3 py-1.5 text-xs font-black uppercase tracking-wide text-slate-700">Waive</button>
                    </>
                  )}
                </div>
              </div>
              {open?.id === i.invoiceId && (
                <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3">
                  {open.action === "paid" ? (
                    <label className="text-xs font-bold text-slate-600">Date received<input type="date" value={date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} className="mt-1 block rounded-lg border-2 border-slate-200 px-2 py-1 text-xs" /></label>
                  ) : null}
                  <label className="min-w-[14rem] flex-1 text-xs font-bold text-slate-600">{open.action === "waived" ? "Reason for waiving (required)" : "Note (optional)"}<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className="mt-1 block w-full rounded-lg border-2 border-slate-200 px-2 py-1 text-xs" /></label>
                  <button disabled={busy || (open.action === "waived" && !note.trim())} onClick={() => void submit()} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-3 py-1.5 text-xs font-black uppercase tracking-wide text-white disabled:opacity-40">{open.action === "paid" ? "Book payment" : "Waive fine"}</button>
                  <button onClick={() => setOpen(null)} className="text-xs font-bold text-slate-500">Cancel</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
