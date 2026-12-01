"use client";

// The public shop for a club or association: merchandise and event tickets. Members who are signed in pay through
// their fees; everyone else orders now and pays when they collect or at the door.

import { useEffect, useMemo, useState, use } from "react";
import { Loader2 } from "lucide-react";
import { bestTier, todayBrisbane, type Product, type Fulfilment } from "@/lib/shop/rules";

type Var = Product["variants"][number] & { remaining: number | null };
type Item = Omit<Product, "variants"> & { variants: Var[]; state: "open" | "not_yet" | "closed" };
interface CartLine { productId: string; variantId: string; qty: number; age: string }

const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";
const labelCls = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-500";
const when = (s?: string) => (s ? new Date(s).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", dateStyle: "medium", timeStyle: "short" }) : "");

export default function ShopPage({ params }: { params: Promise<{ scopeType: string; scopeId: string }> }) {
  const { scopeType, scopeId } = use(params);
  const base = `/api/public/shop/${scopeType}/${scopeId}`;
  const [data, setData] = useState<{ name: string; viewer: { signedIn: boolean; isMember: boolean }; products: Item[] } | null>(null);
  const [error, setError] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [pick, setPick] = useState<Record<string, { variantId: string; qty: string; age: string }>>({});
  const [fulfilment, setFulfilment] = useState<Fulfilment>("pickup");
  const [contact, setContact] = useState({ name: "", email: "", phone: "" });
  const [address, setAddress] = useState({ name: "", line1: "", suburb: "", state: "QLD", postcode: "" });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ orderId: string; payMode: string; totalCents: number } | null>(null);

  useEffect(() => { fetch(base).then(async (r) => { const j = await r.json().catch(() => ({})); if (r.ok) setData(j); else setError(j.error || "Couldn't load the shop"); }).catch(() => setError("Couldn't load the shop")); }, [base]);

  const today = todayBrisbane(new Date());
  const byId = useMemo(() => new Map((data?.products ?? []).map((p) => [p.productId, p])), [data]);
  const isMember = !!data?.viewer.isMember;
  const priceOf = (l: CartLine) => { const p = byId.get(l.productId); if (!p) return null; const a = l.age === "" ? undefined : Number(l.age); return bestTier(p, l.variantId, { isMember, age: a }, today); };
  const total = cart.reduce((s, l) => s + (priceOf(l)?.cents ?? 0) * l.qty, 0);
  const cartProducts = cart.map((l) => byId.get(l.productId)).filter((p): p is Item => !!p);
  const canShip = cartProducts.length > 0 && cartProducts.every((p) => p.shipping), canPickup = cartProducts.length > 0 && cartProducts.every((p) => p.pickup);
  const effective: Fulfilment = fulfilment === "ship" && canShip ? "ship" : "pickup";
  const postage = effective === "ship" ? Math.max(...cartProducts.map((p) => p.shippingCents)) : 0;

  function add(p: Item) {
    const s = pick[p.productId] ?? { variantId: p.variants[0].variantId, qty: "1", age: "" };
    setCart((c) => [...c, { productId: p.productId, variantId: s.variantId, qty: Math.max(1, Number(s.qty) || 1), age: s.age }]);
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const r = await fetch(`${base}/orders`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines: cart.map((l) => ({ productId: l.productId, variantId: l.variantId, qty: l.qty, age: l.age === "" ? undefined : Number(l.age) })), fulfilment: effective, contact: data?.viewer.signedIn ? { ...contact } : contact, address: effective === "ship" ? address : undefined, note }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Couldn't place the order");
      setDone(j.order); setCart([]);
    } catch (err) { setError(err instanceof Error ? err.message : "Couldn't place the order"); } finally { setBusy(false); }
  }

  if (!data && !error) return <div className="flex justify-center p-16"><Loader2 className="h-6 w-6 animate-spin text-slate-400" aria-label="Loading" /></div>;
  return (
    <main className="mx-auto max-w-4xl space-y-4 px-4 py-8">
      <h1 className="text-2xl font-black text-slate-900">{data?.name ?? "Shop"}: shop</h1>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{error}</p>}
      {done && <div role="status" className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">Order <b>{done.orderId}</b> placed, total {money(done.totalCents)}. {done.payMode === "online" ? "Pay it from My Fees." : "Pay when you collect it or at the door."} We have emailed you the details.</div>}
      {data && !data.viewer.isMember && <p className="text-xs font-semibold text-slate-500">{data.viewer.signedIn ? "Your account isn't a member of this organisation, so you'll see the non-member prices." : "Members: sign in first to get member prices and pay through your fees."}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        {data?.products.map((p) => {
          const s = pick[p.productId] ?? { variantId: p.variants[0].variantId, qty: "1", age: "" };
          const set = (k: string, v: string) => setPick({ ...pick, [p.productId]: { ...s, [k]: v } });
          const hasAge = p.tiers.some((t) => t.minAge !== undefined || t.maxAge !== undefined);
          const v = p.variants.find((x) => x.variantId === s.variantId) ?? p.variants[0];
          const shown = p.tiers.filter((t) => !t.variantIds || t.variantIds.includes(v.variantId));
          return (
            <section key={p.productId} className="rounded-2xl border-2 border-slate-100 bg-white p-4">
              <h2 className="text-lg font-black text-slate-900">{p.name}</h2>
              {p.kind === "event" && <p className="text-xs font-bold text-slate-500">{when(p.eventDate)}{p.eventPlace ? `, ${p.eventPlace}` : ""}</p>}
              {p.description && <p className="mt-1 text-sm font-semibold text-slate-600">{p.description}</p>}
              {p.state === "not_yet" && <p className="mt-2 text-xs font-black uppercase text-amber-700">Orders open {when(p.opensAt)}</p>}
              {p.state === "open" && p.closesAt && <p className="mt-2 text-xs font-bold text-slate-500">Orders close {when(p.closesAt)}</p>}
              <ul className="mt-2 space-y-0.5 text-sm font-semibold text-slate-700">{shown.map((t) => <li key={t.tierId}>{t.label}: <b>{money(t.cents)}</b>{t.who !== "anyone" ? ` (${t.who})` : ""}{t.minAge !== undefined || t.maxAge !== undefined ? ` (ages ${t.minAge ?? 0}${t.maxAge !== undefined ? `-${t.maxAge}` : "+"})` : ""}{t.validTo ? ` until ${t.validTo}` : ""}</li>)}</ul>
              {p.state === "open" && (
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div className="col-span-3"><label className={labelCls} htmlFor={`v-${p.productId}`}>{p.kind === "event" ? "Ticket" : "Option"}</label><select id={`v-${p.productId}`} className={inputCls} value={s.variantId} onChange={(e) => set("variantId", e.target.value)}>{p.variants.map((x) => <option key={x.variantId} value={x.variantId} disabled={x.remaining === 0}>{x.label}{x.remaining === 0 ? " (sold out)" : x.remaining !== null && x.remaining <= 5 ? ` (${x.remaining} left)` : ""}</option>)}</select></div>
                  <div><label className={labelCls} htmlFor={`q-${p.productId}`}>How many</label><input id={`q-${p.productId}`} type="number" min={1} max={p.maxPerOrder} className={inputCls} value={s.qty} onChange={(e) => set("qty", e.target.value)} /></div>
                  {hasAge && <div><label className={labelCls} htmlFor={`a-${p.productId}`}>Age</label><input id={`a-${p.productId}`} type="number" min={0} max={120} className={inputCls} value={s.age} onChange={(e) => set("age", e.target.value)} /></div>}
                  <button type="button" onClick={() => add(p)} disabled={v.remaining === 0} className="col-span-3 rounded-xl bg-[#06054e] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Add to order</button>
                </div>)}
            </section>);
        })}
        {data && data.products.length === 0 && <p className="text-sm font-semibold text-slate-600">Nothing is on sale right now.</p>}
      </div>

      {cart.length > 0 && (
        <form onSubmit={submit} className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4">
          <h2 className="text-lg font-black text-slate-900">Your order</h2>
          <ul className="space-y-1 text-sm font-semibold">{cart.map((l, i) => { const p = byId.get(l.productId)!, t = priceOf(l); return <li key={i} className="flex justify-between gap-2"><span>{l.qty} x {p.name} ({p.variants.find((v) => v.variantId === l.variantId)?.label}){t ? `, ${t.label}` : ""}</span><span className="flex gap-3">{t ? money(t.cents * l.qty) : <span className="text-red-700">no price for you</span>}<button type="button" className="text-xs font-black uppercase text-red-700 underline" onClick={() => setCart(cart.filter((_, j) => j !== i))}>Remove</button></span></li>; })}</ul>
          {postage > 0 && <p className="flex justify-between text-sm font-semibold"><span>Postage</span><span>{money(postage)}</span></p>}
          <p className="flex justify-between border-t pt-2 text-base font-black"><span>Total (GST included where it applies)</span><span>{money(total + postage)}</span></p>
          {canShip && canPickup && <div role="radiogroup" aria-label="How do you want it" className="flex gap-4 text-sm font-bold">{(["pickup", "ship"] as Fulfilment[]).map((f) => <label key={f} className="flex items-center gap-2"><input type="radio" name="ful" checked={effective === f} onChange={() => setFulfilment(f)} /> {f === "pickup" ? "Collect" : "Post it to me"}</label>)}</div>}
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className={labelCls} htmlFor="c-name">Name</label><input id="c-name" className={inputCls} value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} required={!data?.viewer.signedIn} /></div>
            <div><label className={labelCls} htmlFor="c-email">Email</label><input id="c-email" type="email" className={inputCls} value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} required={!data?.viewer.signedIn} /></div>
            <div><label className={labelCls} htmlFor="c-phone">Phone (optional)</label><input id="c-phone" className={inputCls} value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} /></div>
          </div>
          {effective === "ship" && <div className="grid gap-3 sm:grid-cols-5">
            {([["name", "Deliver to"], ["line1", "Street address"], ["suburb", "Suburb"], ["state", "State"], ["postcode", "Postcode"]] as const).map(([k, l]) => <div key={k}><label className={labelCls} htmlFor={`ad-${k}`}>{l}</label><input id={`ad-${k}`} required className={inputCls} value={address[k]} onChange={(e) => setAddress({ ...address, [k]: e.target.value })} /></div>)}</div>}
          <div><label className={labelCls} htmlFor="c-note">Note (optional)</label><input id="c-note" maxLength={300} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <button type="submit" disabled={busy || cart.some((l) => !priceOf(l))} className="rounded-xl bg-[#06054e] px-5 py-2.5 text-sm font-black text-white disabled:opacity-50">{busy ? "Placing…" : "Place order"}</button>
        </form>)}
    </main>
  );
}
