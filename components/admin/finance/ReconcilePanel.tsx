"use client";

import { useState } from "react";
import { toast } from "sonner";

interface Line { row: number; date: string; description: string; amountCents: number }
interface Pay { paymentId: string; amountCents: number; status: string; description?: string; reference?: string | null }
interface Result { lines: number; matched: { line: Line; payment: Pay; how: string; alreadyPaid: boolean }[]; unmatchedLines: Line[]; notOnStatement: Pay[]; amountDiffers: { line: Line; payment: Pay }[]; ignoredDebits: number; settled: number }
const money = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const card = "rounded-2xl border-2 border-slate-100 bg-white p-5";
const h2 = "mb-2 text-sm font-black uppercase tracking-wide text-slate-700";

export default function ReconcilePanel({ base }: { base: string }) {
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  const [pick, setPick] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function run(confirm: boolean) {
    setBusy(true);
    const r = await fetch(`${base}/reconcile`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv, confirm, paymentIds: confirm ? pick : [] }) }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as (Result & { error?: string }) | null;
    setBusy(false);
    if (!r?.ok || !d) { toast.error(d?.error ?? "Couldn’t read that file"); return; }
    setRes(d);
    setPick(d.matched.filter((m) => !m.alreadyPaid).map((m) => m.payment.paymentId));
    if (confirm) toast.success(`${d.settled} marked paid`);
  }

  return (
    <div className="space-y-4">
      <div className={card}>
        <h2 className={h2}>Check payments against your bank or Stripe</h2>
        <p className="mb-3 text-sm font-semibold text-slate-600">Download a statement or payout file as CSV (it needs Date, Description and Amount columns) and choose it here. Nothing changes until you tick payments and confirm.</p>
        <input type="file" accept=".csv,text/csv" aria-label="Statement CSV" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setFileName(f.name); setCsv(await f.text()); setRes(null); }} />
        <button type="button" disabled={!csv || busy} onClick={() => run(false)} className="ml-3 rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Check {fileName || "file"}</button>
      </div>
      {res && <>
        <div className={card}>
          <h2 className={h2}>Matched to a payment ({res.matched.length})</h2>
          {res.matched.length === 0 ? <p className="text-sm font-semibold text-slate-500">None.</p> : (
            <table className="w-full text-sm"><thead><tr className="text-left text-xs font-black uppercase text-slate-500"><th scope="col">Mark paid</th><th scope="col">Statement</th><th scope="col">Payment</th><th scope="col" className="text-right">Amount</th></tr></thead>
              <tbody>{res.matched.map((m) => (
                <tr key={m.payment.paymentId} className="border-t border-slate-100">
                  <td className="py-1.5">{m.alreadyPaid ? <span className="text-xs font-bold text-emerald-700">Already paid</span> : <input type="checkbox" aria-label={`Mark ${m.payment.description ?? "payment"} paid`} checked={pick.includes(m.payment.paymentId)} onChange={(e) => setPick(e.target.checked ? [...pick, m.payment.paymentId] : pick.filter((x) => x !== m.payment.paymentId))} />}</td>
                  <td>{m.line.date} {m.line.description}</td><td>{m.payment.description} <span className="text-xs text-slate-400">by {m.how}</span></td><td className="text-right">{money(m.line.amountCents)}</td>
                </tr>))}</tbody></table>
          )}
          {res.matched.some((m) => !m.alreadyPaid) && <button type="button" disabled={busy || pick.length === 0} onClick={() => run(true)} className="mt-3 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Mark {pick.length} paid</button>}
        </div>
        {res.amountDiffers.length > 0 && <div className={card}><h2 className={h2}>Right reference, wrong amount ({res.amountDiffers.length})</h2><ul className="space-y-1 text-sm font-semibold">{res.amountDiffers.map((d) => <li key={d.payment.paymentId}>{d.payment.description}: statement {money(d.line.amountCents)}, expected {money(d.payment.amountCents)}</li>)}</ul></div>}
        <div className={card}><h2 className={h2}>Money in that no payment explains ({res.unmatchedLines.length})</h2>
          {res.unmatchedLines.length === 0 ? <p className="text-sm font-semibold text-slate-500">None.</p> : <ul className="space-y-1 text-sm font-semibold">{res.unmatchedLines.map((l) => <li key={l.row}>{l.date} {l.description}: {money(l.amountCents)}</li>)}</ul>}
        </div>
        <div className={card}><h2 className={h2}>Marked paid by hand but not on the statement ({res.notOnStatement.length})</h2>
          {res.notOnStatement.length === 0 ? <p className="text-sm font-semibold text-slate-500">None.</p> : <ul className="space-y-1 text-sm font-semibold">{res.notOnStatement.map((p) => <li key={p.paymentId}>{p.description}: {money(p.amountCents)}</li>)}</ul>}
        </div>
        <p className="text-xs font-semibold text-slate-500">{res.lines} lines read; {res.ignoredDebits} money-out lines ignored.</p>
      </>}
    </div>
  );
}
