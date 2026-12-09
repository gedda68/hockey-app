"use client";

// Payment page for a shop order (reached from the cart, or the link in the order email): order and contact details,
// the full itemised summary, then the ways to pay - card, PayPal, PayID, bank transfer or cash.

import { Suspense, useCallback, useEffect, useState, use } from "react";
import { useSearchParams } from "next/navigation";
import { CreditCard, Landmark, Banknote, QrCode, Wallet, CheckCircle2 } from "lucide-react";
import { MEMBER_DISCOUNT_PERCENT } from "@/lib/shop/rules";

import BackLink from "@/components/ui/BackLink";
interface Line { qty: number; productName: string; variantLabel: string; tierLabel?: string; grossCents: number; unitCents?: number; listUnitCents?: number; salePercent?: number; earlyBirdKind?: "super" | "early"; earlyBirdPercent?: number; memberDiscountCents?: number }
interface OrderInfo {
  orderId: string; status: string; totalCents: number; subtotalCents: number; shippingCents: number; gstCents: number; lines: Line[];
  methods: { id: string; label: string }[]; options?: { id: string; label: string; available: boolean; details: string[] }[]; manual: string | null; fulfilment: "pickup" | "ship"; note: string; createdAt?: string;
  address: { name: string; line1: string; suburb: string; state: string; postcode: string } | null;
  buyer: { name: string; email: string; isMember: boolean }; scopeType: string; scopeId: string; tickets?: { code: string; label: string }[];
}
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

const METHOD_INFO: Record<string, { icon: typeof CreditCard; label: string; hint: string; next: string; button: (total: string) => string }> = {
  stripe: { icon: CreditCard, label: "Credit or debit card", hint: "Visa, Mastercard or American Express, processed by Stripe.", next: "You will be taken to Stripe's secure payment page to enter your card details, then brought back here with the result. We never see or store your card number.", button: (t) => `Pay ${t} by card` },
  paypal: { icon: Wallet, label: "PayPal", hint: "Pay with your PayPal account, or a card through PayPal.", next: "You will be taken to PayPal to log in and approve the payment, then brought back here with the result.", button: (t) => `Pay ${t} with PayPal` },
  payid: { icon: QrCode, label: "PayID", hint: "Pay from your banking app, usually instant.", next: "", button: () => "Show me the PayID" },
  transfer: { icon: Landmark, label: "Bank transfer", hint: "Transfer to our bank account using your order reference.", next: "", button: () => "Show me the bank details" },
  cash: { icon: Banknote, label: "Cash", hint: "Pay in cash. We hold your order until the payment is received.", next: "", button: () => "Reserve and pay in cash" },
};

function Pay({ orderId }: { orderId: string }) {
  const qs = useSearchParams();
  const t = qs.get("t") ?? "";
  const [info, setInfo] = useState<OrderInfo | null>(null);
  const [error, setError] = useState(qs.get("payment_error") ?? "");
  const [method, setMethod] = useState("");
  const [manual, setManual] = useState<{ reference: string; instructions: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [waited, setWaited] = useState(0);
  const returned = qs.get("paid") === "1";
  const load = useCallback(() => fetch(`/api/public/shop-orders/${orderId}?t=${encodeURIComponent(t)}`).then(async (r) => { const j = await r.json().catch(() => ({})); if (r.ok) { setInfo(j); setMethod((m) => m || j.methods[0]?.id || ""); } else setError("We couldn't find that order. Check the link in your email."); }).catch(() => setError("Couldn't load the order.")), [orderId, t]);
  useEffect(() => { void load(); }, [load]);
  // Back from Stripe or PayPal: the provider can take a moment to confirm, so check a few times.
  useEffect(() => {
    if (!returned || waited >= 8 || (info && info.status !== "awaiting_payment")) return;
    const h = setTimeout(() => { setWaited((n) => n + 1); void load(); }, 2000);
    return () => clearTimeout(h);
  }, [returned, waited, info, load]);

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

  const paid = !!info && ["paid", "fulfilled"].includes(info.status);
  const memberOff = info ? info.lines.reduce((s, l) => s + (l.memberDiscountCents ?? 0), 0) : 0;
  const beforeMember = info ? info.lines.reduce((s, l) => s + l.grossCents + (l.memberDiscountCents ?? 0), 0) : 0;
  const card = "rounded-2xl border-2 border-slate-100 bg-white p-4";
  const head = "mb-2 text-xs font-black uppercase tracking-wide text-slate-500";
  return (
    <div className="mx-auto max-w-3xl space-y-4 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">Payment</h1>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black uppercase text-slate-600">Order {orderId}</span>
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{qs.get("payment_error") && error === qs.get("payment_error") ? `Payment failed: ${error}. You have not been charged. Please try again or choose another way to pay.` : error}</p>}
      {qs.get("cancelled") && !paid && <p role="alert" className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900">Payment cancelled, you have not been charged. You can choose a payment method and try again below.</p>}
      {returned && !paid && info?.status === "awaiting_payment" && <p role="status" className="rounded-xl bg-sky-50 px-3 py-2 text-sm font-bold text-sky-900">{waited < 8 ? "Thanks. We are confirming your payment with the provider…" : "We haven't had confirmation of your payment yet. This page will show it as paid once it arrives, and we will email you. If you were charged, you don't need to pay again."}</p>}
      {info && <>
        {paid && <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-900"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />Payment successful. Thank you, we have emailed your receipt.</p>}
        {info.status === "refunded" && <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-700">This order was refunded.</p>}
        {info.status === "cancelled" && <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-700">This order was cancelled.</p>}

        <div className="grid gap-4 sm:grid-cols-2">
          <section className={card} aria-label="Your details">
            <h2 className={head}>Your details</h2>
            <p className="text-sm font-bold text-slate-900">{info.buyer.name}{info.buyer.isMember && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-800">Member</span>}</p>
            <p className="text-sm font-semibold text-slate-600">{info.buyer.email}</p>
            {info.note && <p className="mt-2 text-sm font-semibold text-slate-600">Note: {info.note}</p>}
          </section>
          <section className={card} aria-label="Collection or delivery">
            <h2 className={head}>{info.fulfilment === "ship" ? "Deliver to" : "Collection"}</h2>
            {info.fulfilment === "ship" && info.address
              ? <p className="text-sm font-semibold text-slate-800">{info.address.name}<br />{info.address.line1}<br />{info.address.suburb} {info.address.state} {info.address.postcode}</p>
              : <p className="text-sm font-semibold text-slate-800">You will collect this order from the club.</p>}
          </section>
        </div>

        <section className={card} aria-label="Order summary">
          <h2 className={head}>Order summary</h2>
          <ul className="space-y-1.5 text-sm font-semibold">
            {info.lines.map((l, i) => { const off = l.earlyBirdPercent ?? l.salePercent ?? 0; const list = (l.listUnitCents ?? 0) * l.qty; const net = (l.unitCents ?? 0) * l.qty || l.grossCents + (l.memberDiscountCents ?? 0); return (
              <li key={i} className="flex justify-between gap-3"><span>{l.qty} x {l.productName} ({l.variantLabel}{l.tierLabel ? `, ${l.tierLabel}` : ""}){off > 0 && <span className="ml-1.5 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-black uppercase text-red-700">{l.earlyBirdPercent ? `${l.earlyBirdKind === "super" ? "Super early bird" : "Early bird"} ${off}% off` : `${off}% off sale`}</span>}</span>
                <span className="whitespace-nowrap">{off > 0 && list > 0 ? <s className="mr-1.5 text-slate-400 decoration-red-600 decoration-2">{money(list)}</s> : null}{money(net)}</span></li>); })}
          </ul>
          <dl className="mt-3 space-y-1 border-t pt-3 text-sm font-semibold">
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{money(beforeMember)}</dd></div>
            {memberOff > 0 && <div className="flex justify-between text-emerald-800"><dt>Member discount ({MEMBER_DISCOUNT_PERCENT}%)</dt><dd>-{money(memberOff)}</dd></div>}
            {info.fulfilment === "ship" && <div className="flex justify-between"><dt>Postage</dt><dd>{money(info.shippingCents)}</dd></div>}
            {info.gstCents > 0 && <div className="flex justify-between text-slate-500"><dt>GST included</dt><dd>{money(info.gstCents)}</dd></div>}
            <div className="flex justify-between border-t pt-2 text-lg font-black text-slate-900"><dt>Total to pay</dt><dd>{money(info.totalCents)}</dd></div>
          </dl>
        </section>

        {info.tickets && info.tickets.length > 0 && paid && <ul className="list-disc pl-5 text-sm font-semibold">{info.tickets.map((k) => <li key={k.code}><a className="underline" href={`/ticket/${k.code}`}>Ticket: {k.label}</a></li>)}</ul>}
        {manual && <div className="space-y-1 rounded-2xl border-2 border-sky-200 bg-sky-50 p-4 text-sm font-semibold text-sky-900"><p className="font-black">How to pay</p><ul className="list-disc pl-5">{manual.instructions.map((x) => <li key={x}>{x}</li>)}</ul></div>}
        {info.status === "awaiting_payment" && info.methods.length > 0 && !manual && (
          <section className={card} aria-label="Payment method">
            <fieldset className="space-y-2"><legend className={head}>How would you like to pay?</legend>
              {(info.options ?? info.methods.map((m) => ({ ...m, available: true, details: [] as string[] }))).map((m) => { const mi = METHOD_INFO[m.id] ?? { icon: Wallet, label: m.label, hint: "", next: "", button: () => "Pay" }, Icon = mi.icon, on = method === m.id; return (
                <div key={m.id}>
                  <label className={`flex items-center gap-3 rounded-xl border-2 p-3 ${!m.available ? "cursor-not-allowed border-slate-100 bg-slate-50 opacity-60" : on ? "cursor-pointer border-[var(--brand-ink,#06054e)] bg-slate-50" : "cursor-pointer border-slate-200"}`}>
                    <input type="radio" name="m" disabled={!m.available} checked={on && m.available} onChange={() => setMethod(m.id)} />
                    <Icon className="h-5 w-5 shrink-0 text-[var(--brand-ink,#06054e)]" aria-hidden="true" />
                    <span><span className="block text-sm font-black text-slate-900">{mi.label}</span><span className="block text-xs font-semibold text-slate-500">{m.available ? mi.hint : "Not set up for this club or association yet."}</span></span>
                  </label>
                  {on && m.available && (mi.next || m.details.length > 0) && <div className="mt-1.5 rounded-xl bg-sky-50 p-3 text-xs font-semibold text-sky-900">{mi.next ? <p>{mi.next}</p> : <><p className="mb-1 font-black">What you will need</p><ul className="list-disc pl-5">{m.details.map((d) => <li key={d}>{d}</li>)}</ul></>}</div>}
                </div>); })}
            </fieldset>
            <button type="button" disabled={busy || !method} onClick={pay} className="mt-3 w-full rounded-xl bg-[var(--brand-frame,#06054e)] px-5 py-3 text-sm font-black text-white disabled:opacity-50 sm:w-auto">{busy ? "One moment…" : (METHOD_INFO[method]?.button ?? ((t: string) => `Pay ${t}`))(money(info.totalCents))}</button>
          </section>)}
        {info.status === "awaiting_payment" && info.methods.length === 0 && !manual && <p className="text-sm font-semibold text-slate-600">{info.manual ? "We are waiting for your payment to arrive." : "Pay when you collect your order or at the door."}</p>}
        <BackLink href={`/shop/${info.scopeType}/${info.scopeId}`}>Back to the shop</BackLink>
      </>}
    </div>
  );
}

export default function ShopOrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  return <Suspense fallback={null}><Pay orderId={orderId} /></Suspense>;
}
