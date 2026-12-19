"use client";

// Books: profit and loss against budget, GST/BAS figures, manual income and expenses, and the Xero export.

import { askConfirm, askText } from "@/lib/ui/dialogs";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Download, Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { CATEGORIES, type BasQuarter, type Direction, type GstCode, type PlLine, type Report } from "@/lib/finance/books";

import PaidServicesPanel from "@/components/admin/finance/PaidServicesPanel";
import ReconcilePanel from "@/components/admin/finance/ReconcilePanel";
import CreditNotesPanel from "@/components/admin/finance/CreditNotesPanel";
type Tab = "report" | "entries" | "budget" | "payments" | "reconcile" | "credits" | "methods" | "services";
interface Pay { paymentId: string; description: string; amountCents: number; status: string; method?: string; reference?: string; refundedCents: number }
interface Settings { stripe?: { accountId?: string; disabled?: boolean }; paypal?: { email?: string; disabled?: boolean }; other?: { label: string; instructions: string }; payid?: { id: string; name: string }; transfer?: { accountName: string; bsb: string; accountNumber: string }; cash?: { note: string } }
interface TxRow { id: string; date: string; direction: Direction; categoryId: string; description: string; payee?: string; grossCents: number; gstCents: number; source: string }

const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";
const labelCls = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-500";
const card = "rounded-2xl border-2 border-slate-100 bg-white p-5";
const money = (c: number) => `${c < 0 ? "-" : ""}$${(Math.abs(c) / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const catLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? id;

async function call(url: string, method = "GET", body?: unknown) {
  const r = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Failed");
  return d;
}

function defaultYear() { const n = new Date(); return n.getMonth() >= 6 ? n.getFullYear() + 1 : n.getFullYear(); }

function Books() {
  const qs = useSearchParams();
  const [scope, setScope] = useState<{ type: "club" | "association"; id: string } | null>(() => {
    const t = qs.get("scope"), id = qs.get("id");
    return (t === "club" || t === "association") && id ? { type: t, id } : null;
  });
  const [typed, setTyped] = useState({ type: "club", id: "" });
  const [year, setYear] = useState(defaultYear());
  const [tab, setTab] = useState<Tab>("report");
  const [error, setError] = useState("");
  const [label, setLabel] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [bas, setBas] = useState<BasQuarter[]>([]);
  const [rows, setRows] = useState<TxRow[]>([]);
  const [budget, setBudget] = useState<Record<string, string>>({});
  const [form, setForm] = useState({ direction: "income" as Direction, date: new Date().toISOString().slice(0, 10), amount: "", gst: "GST" as GstCode, categoryId: "inc-sponsorship", description: "", payee: "", teamId: "" });
  const [teams, setTeams] = useState<{ teamId: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState<Pay[]>([]);
  const [recent, setRecent] = useState<Pay[]>([]);
  const [ps, setPs] = useState({ payidId: "", payidName: "", accName: "", bsb: "", accNo: "", cash: false, cashNote: "", stripeAcct: "", stripeOff: false, ppEmail: "", ppOff: false, otherLabel: "", otherInstr: "" });
  const [open, setOpen] = useState<string[]>([]);

  useEffect(() => {
    if (scope) return;
    fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)).then((d) => {
      const u = d?.user as { clubId?: string | null; associationId?: string | null } | undefined;
      if (u?.clubId) setScope({ type: "club", id: u.clubId }); else if (u?.associationId) setScope({ type: "association", id: u.associationId });
    }).catch(() => undefined);
  }, [scope]);

  const base = scope ? `/api/admin/finance/${scope.type}/${encodeURIComponent(scope.id)}` : "";
  const load = useCallback(async () => {
    if (!base) return;
    try {
      setError("");
      const [r, e, b] = await Promise.all([call(`${base}/report?year=${year}`), call(`${base}/entries?year=${year}`), call(`${base}/budget?year=${year}`)]);
      setReport(r.report); setBas(r.bas); setLabel(r.label); setRows(e.rows); setTeams(e.teams ?? []);
      const [pm, st] = await Promise.all([call(`${base}/payments`), call(`${base}/payment-settings`)]);
      setWaiting(pm.waiting); setRecent(pm.recent); setOpen(st.open);
      const x = st.settings as Settings;
      setPs({ payidId: x.payid?.id ?? "", payidName: x.payid?.name ?? "", accName: x.transfer?.accountName ?? "", bsb: x.transfer?.bsb ?? "", accNo: x.transfer?.accountNumber ?? "", cash: !!x.cash, cashNote: x.cash?.note ?? "", stripeAcct: x.stripe?.accountId ?? "", stripeOff: !!x.stripe?.disabled, ppEmail: x.paypal?.email ?? "", ppOff: !!x.paypal?.disabled, otherLabel: x.other?.label ?? "", otherInstr: x.other?.instructions ?? "" });
      setBudget(Object.fromEntries((b.lines as { categoryId: string; amountCents: number }[]).map((l) => [l.categoryId, (l.amountCents / 100).toFixed(2)])));
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't load"); }
  }, [base, year]);
  useEffect(() => { void load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try { await call(`${base}/entries`, "POST", form); toast.success("Added"); setForm({ ...form, amount: "", description: "", payee: "", teamId: "" }); await load(); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Couldn't add"); } finally { setBusy(false); }
  }
  async function voidEntry(id: string) {
    if (!(await askConfirm("Void this entry? It stays on record but drops out of the reports."))) return;
    try { await call(`${base}/entries?entryId=${encodeURIComponent(id)}`, "DELETE"); toast.success("Voided"); await load(); } catch (err) { toast.error(err instanceof Error ? err.message : "Couldn't void"); }
  }
  async function saveBudget() {
    setBusy(true);
    try {
      const lines = Object.entries(budget).map(([categoryId, v]) => ({ categoryId, amountCents: Math.round(Number(v || 0) * 100) }));
      await call(`${base}/budget`, "PUT", { year, lines }); toast.success("Budget saved"); await load();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Couldn't save"); } finally { setBusy(false); }
  }

  async function payAction(paymentId: string, action: "paid" | "refund", extra: Record<string, unknown> = {}) {
    try { const r = await call(`${base}/payments`, "POST", { paymentId, action, ...extra }); toast.success(action === "paid" ? "Marked paid" : r.viaProvider ? "Refunded through the payment provider" : "Refund recorded. Pay the money back yourself."); await load(); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Couldn't do that"); }
  }
  async function saveMethods(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      await call(`${base}/payment-settings`, "PUT", { payid: { id: ps.payidId, name: ps.payidName }, transfer: { accountName: ps.accName, bsb: ps.bsb, accountNumber: ps.accNo }, cash: { enabled: ps.cash, note: ps.cashNote }, stripe: { accountId: ps.stripeAcct, disabled: ps.stripeOff }, paypal: { email: ps.ppEmail, disabled: ps.ppOff }, other: { label: ps.otherLabel, instructions: ps.otherInstr } });
      toast.success("Saved"); await load();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Couldn't save"); } finally { setBusy(false); }
  }

  const years = Array.from({ length: 6 }, (_, i) => defaultYear() + 1 - i);
  const lineTable = (title: string, lines: PlLine[], total: number, budgetTotal: number) => (
    <div className={card}>
      <h2 className="mb-2 text-sm font-black uppercase tracking-wide text-slate-700">{title}</h2>
      <table className="w-full text-sm"><thead><tr className="text-left text-xs font-black uppercase text-slate-500"><th scope="col" className="py-1">Category</th><th scope="col" className="text-right">Actual</th><th scope="col" className="text-right">Budget</th><th scope="col" className="text-right">Better / worse</th></tr></thead>
        <tbody>{lines.map((l) => <tr key={l.categoryId} className="border-t border-slate-100"><td className="py-1.5 font-semibold">{l.label}</td><td className="text-right">{money(l.actualCents)}</td><td className="text-right">{money(l.budgetCents)}</td><td className={`text-right font-bold ${l.varianceCents < 0 ? "text-red-700" : "text-emerald-700"}`}>{l.budgetCents || l.actualCents ? money(l.varianceCents) : ""}</td></tr>)}
          <tr className="border-t-2 border-slate-300 font-black"><td className="py-1.5">Total</td><td className="text-right">{money(total)}</td><td className="text-right">{money(budgetTotal)}</td><td /></tr></tbody></table>
    </div>
  );

  if (!scope) return (
    <div className={`${card} mx-auto max-w-md space-y-3`}>
      <p className="text-sm font-semibold text-slate-600">Which club or association&apos;s books?</p>
      <div><label className={labelCls} htmlFor="bk-type">Type</label><select id="bk-type" className={inputCls} value={typed.type} onChange={(e) => setTyped({ ...typed, type: e.target.value })}><option value="club">Club</option><option value="association">Association</option></select></div>
      <div><label className={labelCls} htmlFor="bk-id">Club or association id</label><input id="bk-id" className={inputCls} value={typed.id} onChange={(e) => setTyped({ ...typed, id: e.target.value })} /></div>
      <button type="button" disabled={!typed.id.trim()} onClick={() => setScope({ type: typed.type as "club" | "association", id: typed.id.trim() })} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Open books</button>
    </div>
  );

  const cats = CATEGORIES.filter((c) => c.direction === form.direction);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div><label className={labelCls} htmlFor="bk-year">Financial year</label><select id="bk-year" className={inputCls} value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>{y - 1}/{String(y).slice(2)}</option>)}</select></div>
        <p className="pb-2 text-xs font-bold text-slate-500">{label}. Amounts exclude GST. Counted on the day paid.</p>
      </div>
      <div role="tablist" className="flex gap-2">{(["report", "entries", "budget", "payments", "reconcile", "credits", "methods", "services"] as Tab[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-xl px-4 py-2 text-sm font-black ${tab === t ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-white text-slate-700 border-2 border-slate-200"}`}>{t === "report" ? "Profit and loss" : t === "entries" ? "Transactions" : t === "budget" ? "Budget" : t === "payments" ? `Payments${waiting.length ? ` (${waiting.length} to confirm)` : ""}` : t === "reconcile" ? "Check bank" : t === "credits" ? "Credit notes" : t === "methods" ? "Ways to pay" : "Paid people"}</button>)}</div>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{error}</p>}
      {!report && !error && <Loader2 className="h-6 w-6 animate-spin text-slate-400" aria-label="Loading" />}

      {report && tab === "report" && <>
        <div className="grid gap-3 sm:grid-cols-3">
          {[["Income", report.totals.incomeCents], ["Expenses", report.totals.expenseCents], ["Result", report.totals.resultCents]].map(([k, v]) => <div key={String(k)} className={card}><p className={labelCls}>{k}</p><p className="text-2xl font-black text-slate-900">{money(v as number)}</p></div>)}
        </div>
        {lineTable("Income", report.income, report.totals.incomeCents, report.totals.budgetIncomeCents)}
        {lineTable("Expenses", report.expenses, report.totals.expenseCents, report.totals.budgetExpenseCents)}
        <div className={card}>
          <h2 className="mb-2 text-sm font-black uppercase tracking-wide text-slate-700">GST by quarter (BAS figures)</h2>
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs font-black uppercase text-slate-500"><th scope="col">Quarter</th><th scope="col" className="text-right">G1 sales</th><th scope="col" className="text-right">1A GST on sales</th><th scope="col" className="text-right">G11 purchases</th><th scope="col" className="text-right">1B GST on purchases</th><th scope="col" className="text-right">Net GST</th></tr></thead>
            <tbody>{bas.map((q) => <tr key={q.quarter} className="border-t border-slate-100"><td className="py-1.5 font-semibold">Q{q.quarter}, {q.label}</td><td className="text-right">{money(q.g1SalesCents)}</td><td className="text-right">{money(q.gstCollectedCents)}</td><td className="text-right">{money(q.g11PurchasesCents)}</td><td className="text-right">{money(q.gstPaidCents)}</td><td className="text-right font-bold">{money(q.netPayableCents)}</td></tr>)}</tbody></table></div>
          <p className="mt-2 text-xs font-semibold text-slate-500">Figures to help prepare a BAS. Check them with your accountant before lodging.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white" href={`${base}/report?year=${year}&format=xero`}><Download className="h-4 w-4" aria-hidden /> Xero bank statement file</a>
          <a className="inline-flex items-center gap-2 rounded-xl border-2 border-slate-300 px-4 py-2.5 text-sm font-black text-slate-700" href={`${base}/report?year=${year}&format=transactions`}><Download className="h-4 w-4" aria-hidden /> All transactions (CSV)</a>
        </div>
        <p className="text-xs font-semibold text-slate-500">In Xero: Accounting, Bank accounts, choose the account, Import a statement. Xero then matches or codes each line.</p>
      </>}

      {tab === "entries" && <>
        <form onSubmit={add} className={`${card} grid gap-3 sm:grid-cols-6`}>
          <div><label className={labelCls} htmlFor="bk-dir">Type</label><select id="bk-dir" className={inputCls} value={form.direction} onChange={(e) => { const d = e.target.value as Direction; setForm({ ...form, direction: d, categoryId: CATEGORIES.find((c) => c.direction === d)!.id }); }}><option value="income">Income</option><option value="expense">Expense</option></select></div>
          <div><label className={labelCls} htmlFor="bk-date">Date</label><input id="bk-date" type="date" required className={inputCls} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
          <div><label className={labelCls} htmlFor="bk-amt">Amount ($)</label><input id="bk-amt" type="number" step="0.01" min="0.01" required className={inputCls} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
          <div><label className={labelCls} htmlFor="bk-gst">GST</label><select id="bk-gst" className={inputCls} value={form.gst} onChange={(e) => setForm({ ...form, gst: e.target.value as GstCode })}><option value="GST">Includes GST</option><option value="FRE">GST-free</option></select></div>
          <div className="sm:col-span-2"><label className={labelCls} htmlFor="bk-cat">Category</label><select id="bk-cat" className={inputCls} value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>{cats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
          <div className="sm:col-span-3"><label className={labelCls} htmlFor="bk-desc">Description</label><input id="bk-desc" required maxLength={200} className={inputCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          {form.direction === "expense" && teams.length > 0 && <div className="sm:col-span-2"><label className={labelCls} htmlFor="bk-team">For which team (optional)</label><select id="bk-team" className={inputCls} value={form.teamId} onChange={(e) => setForm({ ...form, teamId: e.target.value })}><option value="">Whole club</option>{teams.map((t) => <option key={t.teamId} value={t.teamId}>{t.name}</option>)}</select></div>}
          <div className="sm:col-span-2"><label className={labelCls} htmlFor="bk-payee">Who from or to (optional)</label><input id="bk-payee" maxLength={100} className={inputCls} value={form.payee} onChange={(e) => setForm({ ...form, payee: e.target.value })} /></div>
          <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-1 text-sm font-black uppercase text-slate-700">Another way to pay</legend>
            <div><label className={labelCls} htmlFor="pm-ol">Name</label><input id="pm-ol" className={inputCls} placeholder="e.g. Cheque, EFTPOS at the canteen" value={ps.otherLabel} onChange={(e) => setPs({ ...ps, otherLabel: e.target.value })} /></div>
            <div><label className={labelCls} htmlFor="pm-oi">How to pay</label><input id="pm-oi" className={inputCls} value={ps.otherInstr} onChange={(e) => setPs({ ...ps, otherInstr: e.target.value })} /></div></fieldset>
          <button type="submit" disabled={busy} className="self-end rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Add</button>
        </form>
        <div className={`${card} overflow-x-auto`}><table className="w-full text-sm"><thead><tr className="text-left text-xs font-black uppercase text-slate-500"><th scope="col">Date</th><th scope="col">Category</th><th scope="col">Description</th><th scope="col" className="text-right">Amount</th><th scope="col" className="text-right">GST</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id} className="border-t border-slate-100"><td className="py-1.5">{dmy(r.date)}</td><td>{catLabel(r.categoryId)}</td><td>{r.description}{r.payee ? ` (${r.payee})` : ""}<span className="ml-2 text-xs font-bold text-slate-400">{r.source === "fee_payment" ? "fee payment" : r.source === "ledger" ? "ledger" : ""}</span></td><td className={`text-right font-bold ${r.direction === "income" ? "text-emerald-700" : "text-slate-800"}`}>{r.direction === "income" ? "" : "-"}{money(r.grossCents)}</td><td className="text-right">{money(r.gstCents)}</td><td className="text-right">{r.source === "manual" && <button type="button" onClick={() => voidEntry(r.id)} className="text-xs font-black uppercase text-red-700 underline">Void</button>}</td></tr>)}
            {rows.length === 0 && <tr><td colSpan={6} className="py-4 text-center font-semibold text-slate-500">Nothing recorded for this year yet.</td></tr>}</tbody></table></div>
      </>}

      {tab === "payments" && <>
        <div className={card}><h2 className="mb-2 text-sm font-black uppercase tracking-wide text-slate-700">Waiting for money (PayID, transfer, cash)</h2>
          {waiting.length === 0 ? <p className="text-sm font-semibold text-slate-500">Nothing waiting.</p> : <table className="w-full text-sm"><thead><tr className="text-left text-xs font-black uppercase text-slate-500"><th scope="col">Payment</th><th scope="col">How</th><th scope="col">Reference</th><th scope="col" className="text-right">Amount</th><th scope="col"><span className="sr-only">Action</span></th></tr></thead>
            <tbody>{waiting.map((p) => <tr key={p.paymentId} className="border-t border-slate-100"><td className="py-1.5 font-semibold">{p.description}</td><td>{p.method}</td><td className="font-mono text-xs">{p.reference}</td><td className="text-right">{money(p.amountCents)}</td><td className="text-right"><button type="button" className="text-xs font-black uppercase text-emerald-700 underline" onClick={() => payAction(p.paymentId, "paid")}>Money received</button></td></tr>)}</tbody></table>}</div>
        <div className={card}><h2 className="mb-2 text-sm font-black uppercase tracking-wide text-slate-700">Recent payments</h2>
          <table className="w-full text-sm"><thead><tr className="text-left text-xs font-black uppercase text-slate-500"><th scope="col">Payment</th><th scope="col">Paid by</th><th scope="col">Status</th><th scope="col" className="text-right">Amount</th><th scope="col"><span className="sr-only">Action</span></th></tr></thead>
            <tbody>{recent.map((p) => <tr key={p.paymentId} className="border-t border-slate-100"><td className="py-1.5 font-semibold">{p.description}</td><td>{p.method}</td><td>{p.status.replace("_", " ")}{p.refundedCents ? ` (${money(p.refundedCents)} back)` : ""}</td><td className="text-right">{money(p.amountCents)}</td><td className="text-right">{p.status !== "refunded" && <button type="button" className="text-xs font-black uppercase text-red-700 underline" onClick={async () => { const v = (await askText("Refund how many dollars? Leave empty to refund everything left. Card and PayPal go back automatically; for cash, PayID or transfer you pay the person back yourself.", "")); if (v === null) return; const n = v.trim() === "" ? undefined : Math.round(Number(v) * 100); if (n !== undefined && !(n > 0)) { toast.error("Enter an amount"); return; } void payAction(p.paymentId, "refund", n === undefined ? {} : { amountCents: n }); }}>Refund</button>}</td></tr>)}
              {recent.length === 0 && <tr><td colSpan={5} className="py-3 text-center font-semibold text-slate-500">No payments yet.</td></tr>}</tbody></table></div>
      </>}

      {tab === "reconcile" && <ReconcilePanel base={base} />}
      {tab === "credits" && <CreditNotesPanel base={base} />}
      {tab === "services" && <PaidServicesPanel base={base} />}

      {tab === "methods" && (
        <form onSubmit={saveMethods} className={`${card} space-y-4`}>
          <p className="text-sm font-semibold text-slate-600">Set how <b>you</b> get paid. Card and PayPal money can go straight to your own Stripe and PayPal accounts, and you can add PayID, bank transfer, cash or any other way. Open to payers now: <b>{open.length ? open.join(", ") : "nothing yet"}</b>.</p>
          <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-1 text-sm font-black uppercase text-slate-700">Card (Stripe)</legend>
            <div><label className={labelCls} htmlFor="pm-st">Your Stripe account id (acct_…)</label><input id="pm-st" className={inputCls} placeholder="Leave empty to use the platform account" value={ps.stripeAcct} onChange={(e) => setPs({ ...ps, stripeAcct: e.target.value })} /></div>
            <label className="flex items-center gap-2 self-end text-sm font-bold"><input type="checkbox" checked={ps.stripeOff} onChange={(e) => setPs({ ...ps, stripeOff: e.target.checked })} /> Don&apos;t offer card payments</label></fieldset>
          <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-1 text-sm font-black uppercase text-slate-700">PayPal</legend>
            <div><label className={labelCls} htmlFor="pm-pp">Your PayPal business email</label><input id="pm-pp" type="email" className={inputCls} placeholder="Leave empty to use the platform account" value={ps.ppEmail} onChange={(e) => setPs({ ...ps, ppEmail: e.target.value })} /></div>
            <label className="flex items-center gap-2 self-end text-sm font-bold"><input type="checkbox" checked={ps.ppOff} onChange={(e) => setPs({ ...ps, ppOff: e.target.checked })} /> Don&apos;t offer PayPal</label></fieldset>
          <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-1 text-sm font-black uppercase text-slate-700">PayID</legend>
            <div><label className={labelCls} htmlFor="pm-pid">PayID (email, mobile or ABN)</label><input id="pm-pid" className={inputCls} value={ps.payidId} onChange={(e) => setPs({ ...ps, payidId: e.target.value })} /></div>
            <div><label className={labelCls} htmlFor="pm-pname">Name shown when paying</label><input id="pm-pname" className={inputCls} value={ps.payidName} onChange={(e) => setPs({ ...ps, payidName: e.target.value })} /></div></fieldset>
          <fieldset className="grid gap-3 sm:grid-cols-3"><legend className="mb-1 text-sm font-black uppercase text-slate-700">Bank transfer</legend>
            <div><label className={labelCls} htmlFor="pm-an">Account name</label><input id="pm-an" className={inputCls} value={ps.accName} onChange={(e) => setPs({ ...ps, accName: e.target.value })} /></div>
            <div><label className={labelCls} htmlFor="pm-bsb">BSB</label><input id="pm-bsb" className={inputCls} value={ps.bsb} onChange={(e) => setPs({ ...ps, bsb: e.target.value })} /></div>
            <div><label className={labelCls} htmlFor="pm-acc">Account number</label><input id="pm-acc" className={inputCls} value={ps.accNo} onChange={(e) => setPs({ ...ps, accNo: e.target.value })} /></div></fieldset>
          <fieldset className="space-y-2"><legend className="mb-1 text-sm font-black uppercase text-slate-700">Cash</legend>
            <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={ps.cash} onChange={(e) => setPs({ ...ps, cash: e.target.checked })} /> Accept cash</label>
            {ps.cash && <div><label className={labelCls} htmlFor="pm-cn">Where to pay it</label><input id="pm-cn" className={inputCls} placeholder="e.g. at training, or to the treasurer" value={ps.cashNote} onChange={(e) => setPs({ ...ps, cashNote: e.target.value })} /></div>}</fieldset>
          <button type="submit" disabled={busy} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Save</button>
        </form>
      )}

      {tab === "budget" && (
        <div className={card}>
          <p className="mb-3 text-sm font-semibold text-slate-600">Budget for the year, in dollars excluding GST. Leave a line empty if you aren&apos;t budgeting for it.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["income", "expense"] as Direction[]).map((d) => <fieldset key={d}><legend className="mb-2 text-sm font-black uppercase text-slate-700">{d === "income" ? "Income" : "Expenses"}</legend>
              {CATEGORIES.filter((c) => c.direction === d).map((c) => <div key={c.id} className="mb-2 flex items-center gap-2"><label htmlFor={`b-${c.id}`} className="w-48 text-sm font-semibold text-slate-700">{c.label}</label><input id={`b-${c.id}`} type="number" min="0" step="0.01" className={inputCls} value={budget[c.id] ?? ""} onChange={(e) => setBudget({ ...budget, [c.id]: e.target.value })} /></div>)}</fieldset>)}
          </div>
          <button type="button" disabled={busy} onClick={saveBudget} className="mt-3 rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Save budget</button>
        </div>
      )}
    </div>
  );
}

export default function BooksPage() {
  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Finance" title="Books, budget and GST" subtitle="Profit and loss against budget, BAS figures and a file for Xero." />
      <div className="mx-auto max-w-5xl px-4 py-6"><Suspense fallback={null}><Books /></Suspense></div>
    </div>
  );
}
