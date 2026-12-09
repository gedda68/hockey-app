"use client";

/** My pay (website /my-pay and member portal /admin/my-pay) — everything I'm paid for, by association or club, where each service is up to, and how I get paid. */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth/AuthContext";
import { PAY_STAGES, STAGE_LABEL, centsLabel, type OrgTotals, type PayItem, type PayStage, type PayTotals } from "@/lib/officiating/payLifecycle";

type Pay = { items: PayItem[]; totals: PayTotals; byOrg: OrgTotals[]; payout: { method: string; masked: string } | null };
const empty = { method: "bank", accountName: "", bsb: "", accountNumber: "", paypalEmail: "", payid: "", abn: "" };
const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold";
const when = (s?: string | null) => (s ? new Date(s).toLocaleDateString("en-AU", { dateStyle: "medium" }) : "Date TBC");

function Tracker({ stage }: { stage: PayStage }) {
  if (stage === "declined" || stage === "cancelled") return <span className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-black uppercase text-slate-600">{STAGE_LABEL[stage]}</span>;
  const at = PAY_STAGES.indexOf(stage);
  return (
    <ol className="flex flex-wrap items-center gap-1" aria-label={`Stage: ${STAGE_LABEL[stage]}`}>
      {PAY_STAGES.map((s, i) => (
        <li key={s} className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${i < at ? "bg-emerald-100 text-emerald-800" : i === at ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-slate-100 text-slate-400"}`}>{STAGE_LABEL[s]}</li>
      ))}
    </ol>
  );
}

export default function MyPay() {
  const { isAuthenticated, isLoading, user } = useAuth();
  const [pay, setPay] = useState<Pay | null>(null);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"all" | "owed" | "upcoming" | "paid">("all");

  const load = useCallback(async () => {
    const r = await fetch("/api/member/my-pay");
    if (!r.ok) { toast.error("Could not load your pay"); return; }
    const d = (await r.json()) as Pay;
    setPay(d);
    setEditing(!d.payout);
  }, []);
  useEffect(() => {
    if (!isAuthenticated) return;
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [isAuthenticated, load]);

  async function savePayout(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await fetch("/api/member/payout-details", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    setBusy(false);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(d.error ?? "Could not save"); return; }
    toast.success("Payout details saved");
    setForm(empty);
    await load();
  }

  if (isLoading) return <div className="mx-auto max-w-3xl px-4 py-12 font-bold text-slate-500">Loading…</div>;
  if (!isAuthenticated) return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">My pay</h1>
      <p className="mt-4 font-bold text-slate-600">Sign in to see what you have been paid and what you are still owed.</p>
      <Link href="/login?callbackUrl=/my-pay" className="mt-6 inline-block rounded-xl bg-[var(--brand-frame,#06054e)] px-5 py-2 text-sm font-black text-white">Log in</Link>
    </div>
  );
  if (!user?.memberId) return <div className="mx-auto max-w-3xl px-4 py-12 font-bold text-slate-600">Your login has no linked member profile, so pay can&apos;t be matched. Contact your association.</div>;

  const t = pay?.totals;
  const items = (pay?.items ?? []).filter((i) => filter === "all" || (filter === "owed" && (i.stage === "completed" || i.stage === "approved")) || (filter === "upcoming" && (i.stage === "allocated" || i.stage === "accepted")) || (filter === "paid" && i.stage === "paid"));
  const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10">
      <div>
        <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">My pay</h1>
        <p className="mt-1 text-sm font-semibold text-slate-600">Every match and duty you are paid for, from every association and club, in one place.</p>
      </div>

      {t && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className={card}><p className="text-xs font-black uppercase text-slate-500">Owed to you</p><p className="text-3xl font-black text-[var(--brand-ink,#06054e)]">{centsLabel(t.outstandingCents)}</p><p className="text-xs font-semibold text-slate-500">Worked, waiting to be paid</p></div>
          <div className={card}><p className="text-xs font-black uppercase text-slate-500">Coming up</p><p className="text-3xl font-black text-slate-700">{centsLabel(t.upcomingCents)}</p><p className="text-xs font-semibold text-slate-500">Allocated or accepted, not yet played</p></div>
          <div className={card}><p className="text-xs font-black uppercase text-slate-500">Paid</p><p className="text-3xl font-black text-emerald-700">{centsLabel(t.paidCents)}</p><p className="text-xs font-semibold text-slate-500">Already in your account</p></div>
        </div>
      )}
      {t && t.unpricedCount > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-800">{t.unpricedCount} {t.unpricedCount === 1 ? "service has" : "services have"} no rate set yet, so it isn&apos;t in these totals.</p>}

      <section className={card} aria-labelledby="payout-h">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="payout-h" className="font-black text-[var(--brand-ink,#06054e)]">How you get paid</h2>
          {pay?.payout && !editing && <button type="button" className="text-xs font-black uppercase underline" onClick={() => setEditing(true)}>Change</button>}
        </div>
        {pay?.payout && !editing ? (
          <p className="mt-2 text-sm font-bold text-slate-700">{pay.payout.masked}<span className="ml-2 font-semibold text-slate-500">Used by every association and club that pays you.</span></p>
        ) : (
          <form onSubmit={savePayout} className="mt-3 grid gap-3 sm:grid-cols-2">
            {!pay?.payout && <p className="sm:col-span-2 rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-800">Add your payout details so you can be paid.</p>}
            <div className="sm:col-span-2"><label htmlFor="po-m" className="mb-1 block text-xs font-black uppercase text-slate-500">Pay me by</label>
              <select id="po-m" className={field} value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}><option value="bank">Bank transfer</option><option value="paypal">PayPal</option><option value="payid">PayID</option></select></div>
            {form.method === "bank" && <>
              <div className="sm:col-span-2"><label htmlFor="po-n" className="mb-1 block text-xs font-black uppercase text-slate-500">Name on account</label><input id="po-n" className={field} value={form.accountName} onChange={(e) => setForm({ ...form, accountName: e.target.value })} /></div>
              <div><label htmlFor="po-b" className="mb-1 block text-xs font-black uppercase text-slate-500">BSB</label><input id="po-b" className={field} inputMode="numeric" value={form.bsb} onChange={(e) => setForm({ ...form, bsb: e.target.value })} /></div>
              <div><label htmlFor="po-a" className="mb-1 block text-xs font-black uppercase text-slate-500">Account number</label><input id="po-a" className={field} inputMode="numeric" value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} /></div></>}
            {form.method === "paypal" && <div className="sm:col-span-2"><label htmlFor="po-p" className="mb-1 block text-xs font-black uppercase text-slate-500">PayPal email</label><input id="po-p" type="email" className={field} value={form.paypalEmail} onChange={(e) => setForm({ ...form, paypalEmail: e.target.value })} /></div>}
            {form.method === "payid" && <div className="sm:col-span-2"><label htmlFor="po-i" className="mb-1 block text-xs font-black uppercase text-slate-500">PayID (email, mobile or ABN)</label><input id="po-i" className={field} value={form.payid} onChange={(e) => setForm({ ...form, payid: e.target.value })} /></div>}
            <div className="sm:col-span-2"><label htmlFor="po-abn" className="mb-1 block text-xs font-black uppercase text-slate-500">ABN (optional)</label><input id="po-abn" className={field} inputMode="numeric" value={form.abn} onChange={(e) => setForm({ ...form, abn: e.target.value })} /></div>
            <div className="sm:col-span-2 flex gap-2"><button type="submit" disabled={busy} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2 text-sm font-black text-white disabled:opacity-50">Save</button>{pay?.payout && <button type="button" className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-black" onClick={() => setEditing(false)}>Cancel</button>}</div>
          </form>
        )}
      </section>

      {pay && pay.byOrg.length > 0 && (
        <section className={card} aria-labelledby="org-h">
          <h2 id="org-h" className="mb-2 font-black text-[var(--brand-ink,#06054e)]">By association and club</h2>
          <table className="w-full text-sm"><thead><tr className="text-left text-xs font-black uppercase text-slate-500"><th scope="col" className="py-1">Who pays</th><th scope="col" className="text-right">Owed</th><th scope="col" className="text-right">Coming up</th><th scope="col" className="text-right">Paid</th></tr></thead>
            <tbody>{pay.byOrg.map((o) => <tr key={o.associationId} className="border-t border-slate-100"><td className="py-1.5 font-bold">{o.associationName}</td><td className="text-right font-bold">{centsLabel(o.outstandingCents)}</td><td className="text-right">{centsLabel(o.upcomingCents)}</td><td className="text-right text-emerald-700">{centsLabel(o.paidCents)}</td></tr>)}</tbody></table>
        </section>
      )}

      <section aria-labelledby="svc-h">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="svc-h" className="font-black text-[var(--brand-ink,#06054e)]">Your services</h2>
          <div className="flex gap-1" role="group" aria-label="Filter services">
            {([["all", "All"], ["owed", "Owed"], ["upcoming", "Coming up"], ["paid", "Paid"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1 text-xs font-black ${filter === k ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-slate-100 text-slate-600"}`}>{l}</button>)}
          </div>
        </div>
        {items.length === 0 ? <p className={`${card} text-center font-bold text-slate-500`}>Nothing here yet.</p> : (
          <ul className="space-y-3">{items.map((i) => (
            <li key={i.key} className={card}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-black text-[var(--brand-ink,#06054e)]">{i.description}</p>
                  <p className="text-sm font-semibold text-slate-600">{i.associationName ?? i.associationId} · {i.role}{i.matchLevel ? ` · ${i.matchLevel}` : ""} · {when(i.scheduledStart)}</p>
                </div>
                <div className="text-right"><p className="text-lg font-black">{i.amountCents == null ? "Rate not set" : centsLabel(i.amountCents)}</p>{i.estimated && <p className="text-[11px] font-bold text-slate-500">Estimate from the rate card</p>}{i.stage === "paid" && i.paidAt && <p className="text-[11px] font-bold text-emerald-700">Paid {when(i.paidAt)}</p>}</div>
              </div>
              <div className="mt-3"><Tracker stage={i.stage} /></div>
              {i.stage === "allocated" && <p className="mt-2 text-xs font-bold text-slate-500">Waiting for you to accept. <Link href="/my-umpiring" className="underline">Respond to this match</Link></p>}
            </li>))}</ul>
        )}
      </section>
    </div>
  );
}
