"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { centsToDecimal } from "@/lib/officiating/centralPayments";

type Statement = { payeePersonId: string; name: string | null; payout?: string; payoutReady?: boolean; lines: number; guestLines: number; totals: Record<string, number>; byAssociation: Record<string, Record<string, number>> };
type Batch = { batchId: string; status: "open" | "paid" | "cancelled"; createdAt: string; payees: number; totals: Record<string, number>; lineIds: string[] };

const money = (t: Record<string, number>) => Object.entries(t).map(([c, v]) => `${c} ${centsToDecimal(v)}`).join(" · ") || "—";

export default function CentralUmpirePayments() {
  const [statements, setStatements] = useState<Statement[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [batches, setBatches] = useState<Batch[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    const [a, b] = await Promise.all([fetch("/api/admin/umpire-payments/central", { cache: "no-store" }), fetch("/api/admin/umpire-payments/central/batches", { cache: "no-store" })]);
    const aj = await a.json().catch(() => ({})), bj = await b.json().catch(() => ({}));
    setLoaded(true);
    if (!a.ok) { setError(aj.error || "Could not load payments"); return; }
    setStatements(aj.statements ?? []); setTotals(aj.totals ?? {}); setBatches(bj.batches ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act = async (url: string, init: RequestInit, ok: string) => {
    setBusy(true);
    try {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) toast.error(j.error || "That didn't work"); else { toast.success(ok); await load(); }
    } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="rounded-3xl bg-[var(--brand-frame,#06054e)] p-8 text-white">
        <p className="text-xs font-black uppercase tracking-widest text-white/70">Officials</p>
        <h1 className="text-3xl font-black">Central umpire payments</h1>
        <p className="mt-1 text-sm font-bold text-white/80">One statement and one payment per umpire, across every association that pays through the central system.</p>
      </div>
      {error && <p className="rounded-xl bg-red-50 p-4 font-bold text-red-700">{error}</p>}

      <section className="rounded-3xl border border-slate-100 bg-white p-6 shadow">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-[var(--brand-ink,#06054e)]">Approved and waiting to be paid</h2>
            <p className="text-sm font-bold text-slate-500">{statements.length} umpire{statements.length === 1 ? "" : "s"} · {money(totals)}</p>
          </div>
          <button disabled={busy || !statements.length} onClick={() => act("/api/admin/umpire-payments/central/batches", { method: "POST", body: "{}" }, "Payout batch created")}
            className="rounded-xl bg-[var(--brand-accent,#facc15)] px-5 py-2.5 text-sm font-black text-[var(--brand-on-accent,#06054e)] disabled:opacity-40">Create payout batch</button>
        </div>
        {!loaded ? <p role="status" className="font-bold text-slate-400">Loading…</p> : statements.length === 0 ? <p className="font-bold text-slate-400">Nothing is waiting. Lines appear here once an association that pays centrally approves them.</p> : (
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b text-xs font-black uppercase text-slate-500"><th className="py-2">Umpire</th><th>Matches</th><th>Owed by</th><th className="text-right">Total</th></tr></thead>
            <tbody>{statements.map((s) => (
              <tr key={s.payeePersonId} className="border-b border-slate-100">
                <td className="py-2 font-bold">{s.name ?? s.payeePersonId}<span className="ml-2 text-xs font-bold text-slate-400">{s.payeePersonId}</span>{s.payout && <div className={`text-xs font-bold ${s.payoutReady ? "text-slate-500" : "text-amber-700"}`}>{s.payoutReady ? s.payout : "No payout details yet. They can add them under My pay."}</div>}</td>
                <td>{s.lines}{s.guestLines ? <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-700">{s.guestLines} guest</span> : null}</td>
                <td className="text-xs font-bold text-slate-500">{Object.entries(s.byAssociation).map(([a, t]) => `${a}: ${money(t)}`).join(" · ")}</td>
                <td className="text-right font-black">{money(s.totals)}</td>
              </tr>))}</tbody>
          </table>)}
      </section>

      <section className="rounded-3xl border border-slate-100 bg-white p-6 shadow">
        <h2 className="mb-4 text-xl font-black text-[var(--brand-ink,#06054e)]">Payout batches</h2>
        {!loaded ? <p role="status" className="font-bold text-slate-400">Loading…</p> : batches.length === 0 ? <p className="font-bold text-slate-400">No batches yet.</p> : (
          <ul className="space-y-3">{batches.map((b) => (
            <li key={b.batchId} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-100 p-4">
              <div>
                <p className="font-black">{b.batchId} <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${b.status === "paid" ? "bg-green-100 text-green-700" : b.status === "open" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-500"}`}>{b.status}</span></p>
                <p className="text-xs font-bold text-slate-500">{new Date(b.createdAt).toLocaleString("en-AU")} · {b.payees} umpire{b.payees === 1 ? "" : "s"} · {b.lineIds.length} lines · {money(b.totals)}</p>
              </div>
              <div className="flex gap-2">
                <a href={`/api/admin/umpire-payments/central/batches?batchId=${encodeURIComponent(b.batchId)}&format=csv`} className="rounded-lg border-2 border-slate-200 px-3 py-1.5 text-xs font-black">Payment file (CSV)</a>
                {b.status === "open" && <>
                  <button disabled={busy} onClick={async () => (await askConfirm(`Mark ${b.batchId} as paid? Every line in it becomes paid and is recorded as an expense for its association.`)) && act(`/api/admin/umpire-payments/central/batches/${encodeURIComponent(b.batchId)}`, { method: "PATCH", body: JSON.stringify({ action: "mark-paid" }) }, "Batch marked paid")} className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-black text-white">Mark paid</button>
                  <button disabled={busy} onClick={() => act(`/api/admin/umpire-payments/central/batches/${encodeURIComponent(b.batchId)}`, { method: "PATCH", body: JSON.stringify({ action: "cancel" }) }, "Batch cancelled")} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-black">Cancel</button>
                </>}
              </div>
            </li>))}</ul>)}
      </section>
    </div>
  );
}
