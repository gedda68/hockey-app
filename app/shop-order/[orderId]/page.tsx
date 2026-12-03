"use client";

// Pay for a shop order from the link in the order email: card, PayPal, PayID, bank transfer or cash.

import { Suspense, useCallback, useEffect, useState, use } from "react";
import { useSearchParams } from "next/navigation";

interface OrderInfo { orderId: string; status: string; totalCents: number; lines: { qty: number; productName: string; variantLabel: string; grossCents: number; unitCents?: number; listUnitCents?: number; salePercent?: number; earlyBirdKind?: "super" | "early"; earlyBirdPercent?: number; memberDiscountCents?: number }[]; methods: { id: string; label: string }[]; manual: string | null }
const money = (c: number) => `$${(c / 100).toFixed(2)}`;
import { MEMBER_DISCOUNT_PERCENT } from "@/lib/shop/rules";

function Pay({ orderId }: { orderId: string }) {
  const qs = useSearchParams();
  const t = qs.get("t") ?? "";
  const [info, setInfo] = useState<OrderInfo | null>(null);
  const [error, setError] = useState(qs.get("payment_error") ?? "");
  const [method, setMethod] = useState("");
  const [manual, setManual] = useState<{ reference: string; instructions: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => fetch(`/api/public/shop-orders/${orderId}?t=${encodeURIComponent(t)}`).then(async (r) => { const j = await r.json().catch(() => ({})); if (r.ok) { setInfo(j); setMethod((m) => m || j.methods[0]?.id || ""); } else setError("We couldn't find that order. Check the link in your email."); }).catch(() => setError("Couldn't load the order.")), [orderId, t]);
  useEffect(() => { void load(); }, [load]);

  async function pay() {
    setBusy(true); setError("");
    try {
      const r = await fetch(`/api/public/shop-orders/${orderId}/pay`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ t, method }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Couldn't start the payment");
      if (j.kind === "redirect") { window.location.href = j.url; return; }
      if (j.kind === "manual") setManual({ reference: j.reference, instructions: j.instructions });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't start the payment"); } finally { setBusy(false); }
  }

  const paid = info && ["paid", "fulfilled"].includes(info.status);
  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-10">
      <h1 className="text-2xl font-black text-slate-900">Your order {orderId}</h1>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{error}</p>}
      {qs.get("cancelled") && !paid && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900">Payment cancelled. You can try again below.</p>}
      {info && <>
        <ul className="space-y-1 rounded-2xl border-2 border-slate-100 bg-white p-4 text-sm font-semibold">{info.lines.map((l, i) => { const off = l.earlyBirdPercent ?? l.salePercent ?? 0; return <li key={i} className="flex justify-between"><span>{l.qty} x {l.productName} ({l.variantLabel}){off > 0 && <span className="ml-1.5 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-black uppercase text-red-700">{l.earlyBirdPercent ? `${l.earlyBirdKind === "super" ? "Super early bird" : "Early bird"} ${off}% off` : `${off}% off sale`}</span>}</span><span>{off > 0 && l.listUnitCents ? <s className="mr-1.5 text-slate-400 decoration-red-600 decoration-2">{money(l.listUnitCents * l.qty)}</s> : null}{money((l.unitCents ?? 0) * l.qty || l.grossCents + (l.memberDiscountCents ?? 0))}</span></li>; })}{(() => { const m = info.lines.reduce((s, l) => s + (l.memberDiscountCents ?? 0), 0); return m > 0 ? <li className="flex justify-between text-emerald-800"><span>Member discount ({MEMBER_DISCOUNT_PERCENT}%)</span><span>-{money(m)}</span></li> : null; })()}<li className="flex justify-between border-t pt-2 font-black"><span>Total</span><span>{money(info.totalCents)}</span></li></ul>
        {paid && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-900">Paid. Thank you.</p>}
        {info.status === "refunded" && <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-700">This order was refunded.</p>}
        {info.status === "cancelled" && <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-700">This order was cancelled.</p>}
        {manual && <div className="space-y-1 rounded-2xl border-2 border-sky-200 bg-sky-50 p-4 text-sm font-semibold text-sky-900"><p className="font-black">How to pay</p><ul className="list-disc pl-5">{manual.instructions.map((x) => <li key={x}>{x}</li>)}</ul></div>}
        {info.status === "awaiting_payment" && info.methods.length > 0 && !manual && (
          <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4">
            <fieldset className="space-y-1.5"><legend className="text-xs font-black uppercase tracking-wide text-slate-500">How would you like to pay?</legend>
              {info.methods.map((m) => <label key={m.id} className="flex items-center gap-2 text-sm font-bold text-slate-800"><input type="radio" name="m" checked={method === m.id} onChange={() => setMethod(m.id)} />{m.label}</label>)}</fieldset>
            <button type="button" disabled={busy || !method} onClick={pay} className="rounded-xl bg-[#06054e] px-5 py-2.5 text-sm font-black text-white disabled:opacity-50">{busy ? "One moment…" : `Pay ${money(info.totalCents)}`}</button>
          </div>)}
        {info.status === "awaiting_payment" && info.methods.length === 0 && !manual && <p className="text-sm font-semibold text-slate-600">{info.manual ? "We are waiting for your payment to arrive." : "Pay when you collect your order or at the door."}</p>}
      </>}
    </main>
  );
}

export default function ShopOrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  return <Suspense fallback={null}><Pay orderId={orderId} /></Suspense>;
}
