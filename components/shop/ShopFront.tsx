"use client";
/* eslint-disable @next/next/no-img-element -- photos and QR codes come from our own API, not a static asset */

// The public shop for a club or association (the page at /shop/… and the Shop page of a club website): merchandise and event tickets. Members who are signed in pay through
// their fees; everyone else orders now and pays when they collect or at the door.

import { useContext, useEffect, useMemo, useState } from "react";
import { ActivePageContext } from "@/components/clubs/activePage";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import TypeaheadSelect from "@/components/ui/TypeaheadSelect";
import { onShopPage, EARLY_BIRD_LABELS, GENDERS, MEMBER_DISCOUNT_PERCENT, activeEarlyBird, ageOn, bestTier, lineAmounts, salePrice, todayBrisbane, type Product, type Fulfilment } from "@/lib/shop/rules";

import BackLink from "@/components/ui/BackLink";
type Var = Product["variants"][number] & { remaining: number | null };
type Item = Omit<Product, "variants"> & { variants: Var[]; state: "open" | "not_yet" | "closed" };
interface CartLine { productId: string; variantId: string; qty: number; dob: string }

/** Pill for an option's stock: nothing for unlimited / plenty, "Low stock" under 10, "Sold out" at 0. Never the count. */
export function stockBadge(remaining: number | null): { text: string; tone: "red" | "amber" } | undefined {
  if (remaining === null) return undefined;
  if (remaining <= 0) return { text: "Sold out", tone: "red" };
  if (remaining < 10) return { text: "Low stock", tone: "amber" };
  return undefined;
}

export type ShopSection = { key: string; title: string; items: Item[] };
/** Playing kit, merchandise, event tickets and fundraising, in that order; empty ones are left out. */
export function sections(products: Item[]): ShopSection[] {
  const defs: { key: string; title: string; test: (p: Item) => boolean }[] = [
    { key: "kit", title: "Playing kit", test: (p) => p.kind !== "event" && p.categoryId === "inc-uniform" },
    { key: "merch", title: "Merchandise", test: (p) => p.kind !== "event" && p.categoryId !== "inc-uniform" && p.categoryId !== "inc-fundraising" },
    { key: "events", title: "Event tickets", test: (p) => p.kind === "event" },
    { key: "fundraising", title: "Fundraising", test: (p) => p.kind !== "event" && p.categoryId === "inc-fundraising" },
  ];
  return defs.map((d) => ({ key: d.key, title: d.title, items: products.filter(d.test) })).filter((x) => x.items.length > 0);
}

const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";
const labelCls = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-500";
const when = (s?: string) => (s ? new Date(s).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", dateStyle: "medium", timeStyle: "short" }) : "");

/** Next/previous photo index, wrapping round. */
export function stepIndex(i: number, delta: number, count: number): number {
  return count <= 0 ? 0 : (((i + delta) % count) + count) % count;
}

function Arrow({ dir, onClick, big = false }: { dir: "prev" | "next"; onClick: () => void; big?: boolean }) {
  return (
    <button
      type="button"
      aria-label={dir === "prev" ? "Previous photo" : "Next photo"}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`absolute top-1/2 -translate-y-1/2 ${dir === "prev" ? "left-2" : "right-2"} flex ${big ? "h-12 w-12 text-2xl" : "h-8 w-8 text-lg"} items-center justify-center rounded-full bg-black/55 font-black text-white hover:bg-black/75 focus:outline-none focus:ring-2 focus:ring-white`}
    >
      {dir === "prev" ? "‹" : "›"}
    </button>
  );
}

function Lightbox({ images, start, onClose }: { images: { imageId: string; alt: string }[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const go = (d: number) => setI((x) => stepIndex(x, d, images.length));
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", key); document.body.style.overflow = prev; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const cur = images[i] ?? images[0];
  // Drawn on document.body: the shop sits in a container, which would otherwise trap a fixed overlay.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Product photos" className="fixed inset-0 z-[10050] flex items-center justify-center bg-black/85 p-4" onClick={onClose}>
      <button type="button" aria-label="Close" onClick={onClose} className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-2xl font-black text-white hover:bg-white/30">×</button>
      <div className="relative flex max-h-full w-full max-w-4xl flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
        <div className="relative w-full">
          <img src={`/api/public/shop-images/${cur.imageId}`} alt={cur.alt || "Product photo"} className="mx-auto max-h-[78vh] w-auto max-w-full rounded-xl object-contain" />
          {images.length > 1 && <><Arrow dir="prev" big onClick={() => go(-1)} /><Arrow dir="next" big onClick={() => go(1)} /></>}
        </div>
        {images.length > 1 && <p className="text-sm font-bold text-white/80">{i + 1} of {images.length}</p>}
      </div>
    </div>,
    document.body,
  );
}

function PhotoStrip({ images }: { images: { imageId: string; alt: string }[] }) {
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(false);
  const cur = images[i] ?? images[0];
  const go = (d: number) => setI((x) => stepIndex(x, d, images.length));
  return (
    <div className="space-y-1.5">
      <div className="relative">
        <button type="button" onClick={() => setOpen(true)} aria-label="Enlarge photo" className="block w-full cursor-zoom-in">
          <img src={`/api/public/shop-images/${cur.imageId}`} alt={cur.alt || "Product photo"} className="h-52 w-full rounded-xl object-cover" />
        </button>
        {images.length > 1 && <><Arrow dir="prev" onClick={() => go(-1)} /><Arrow dir="next" onClick={() => go(1)} /></>}
        {images.length > 1 && <span aria-label={`${images.length} photos`} className="pointer-events-none absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-xs font-black text-white">{images.length}</span>}
      </div>
      {images.length > 1 && <div className="flex gap-1.5">{images.map((im, j) => <button key={im.imageId} type="button" aria-label={`Show photo ${j + 1}`} aria-pressed={j === i} onClick={() => setI(j)} className={`h-12 w-12 overflow-hidden rounded-lg border-2 ${j === i ? "border-[var(--brand-ink,#06054e)]" : "border-transparent"}`}><img src={`/api/public/shop-images/${im.imageId}`} alt="" className="h-full w-full object-cover" /></button>)}</div>}
      {open && <Lightbox images={images} start={i} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** The shop shows products and adds them to the cart; the cart page ("cart") is where the order is checked, details entered and payment started. */
export default function ShopFront({ scopeType, scopeId, hideHeading = false, mode = "shop" }: { scopeType: string; scopeId: string; hideHeading?: boolean; mode?: "shop" | "cart" }) {
  const base = `/api/public/shop/${scopeType}/${scopeId}`;
  const router = useRouter();
  const activePage = useContext(ActivePageContext); // set on a club website page with several buttons
  const cartKey0 = `hockey-shop-cart:${scopeType}:${scopeId}`, returnKey = `hockey-shop-return:${scopeType}:${scopeId}`;
  const cartPath = `/shop/${scopeType}/${scopeId}/cart`;
  const [data, setData] = useState<{ name: string; viewer: { signedIn: boolean; isMember: boolean }; products: Item[] } | null>(null);
  const [error, setError] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartLoaded, setCartLoaded] = useState(false);
  const [backTo, setBackTo] = useState(`/shop/${scopeType}/${scopeId}`);
  useEffect(() => { try { const r = sessionStorage.getItem(returnKey); if (r && r.startsWith("/") && !r.startsWith("//")) setBackTo(r); } catch { /* ignore */ } }, [returnKey]);
  // The cart lives in this browser tab's storage so it follows the customer from the shop to the cart page.
  useEffect(() => { try { const raw = sessionStorage.getItem(cartKey0); if (raw) { const v = JSON.parse(raw); if (Array.isArray(v)) setCart(v.filter((l) => l && typeof l.productId === "string" && typeof l.variantId === "string" && Number(l.qty) >= 1).map((l) => ({ productId: l.productId, variantId: l.variantId, qty: Math.round(Number(l.qty)), dob: typeof l.dob === "string" ? l.dob : "" }))); } } catch { /* storage unavailable: the cart lasts this page only */ } setCartLoaded(true); }, [cartKey0]);
  useEffect(() => { if (!cartLoaded) return; try { sessionStorage.setItem(cartKey0, JSON.stringify(cart)); } catch { /* ignore */ } }, [cart, cartLoaded, cartKey0]);
  const [pick, setPick] = useState<Record<string, { variantId: string; qty: string; dob: string }>>({});
  const [quote, setQuote] = useState<{ cents: number | null; error: string }>({ cents: null, error: "" });
  const [fulfilment, setFulfilment] = useState<Fulfilment>("pickup");
  const [contact, setContact] = useState({ name: "", email: "", phone: "" });
  const [address, setAddress] = useState({ name: "", line1: "", suburb: "", state: "QLD", postcode: "" });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [done, setDone] = useState<{ orderId: string; payMode: string; totalCents: number; payUrl?: string; tickets?: { code: string; label: string }[] } | null>(null);

  useEffect(() => { fetch(base).then(async (r) => { const j = await r.json().catch(() => ({})); if (r.ok) setData(j); else setError(j.error || "Couldn't load the shop"); }).catch(() => setError("Couldn't load the shop")); }, [base]);

  const today = todayBrisbane(new Date());
  const byId = useMemo(() => new Map((data?.products ?? []).map((p) => [p.productId, p])), [data]);
  const isMember = !!data?.viewer.isMember;
  const priceOf = (l: CartLine) => { const p = byId.get(l.productId); if (!p) return null; const refDay = p.kind === "event" && p.eventDate ? p.eventDate.slice(0, 10) : today; const a = l.dob ? ageOn(l.dob, refDay) : undefined; return bestTier(p, l.variantId, { isMember, age: a }, today); };
  const amountsOf = (l: CartLine) => { const p = byId.get(l.productId), t = priceOf(l); return p && t ? lineAmounts(p, t.cents, l.qty, isMember, today) : null; };
  // Itemised: sale prices first, then the member discount as its own line, so the order adds up in front of the buyer.
  const beforeMember = cart.reduce((s, l) => { const a = amountsOf(l); return s + (a ? a.unitCents * l.qty : 0); }, 0);
  const memberOff = cart.reduce((s, l) => s + (amountsOf(l)?.memberDiscountCents ?? 0), 0);
  const total = beforeMember - memberOff;
  const cartProducts = cart.map((l) => byId.get(l.productId)).filter((p): p is Item => !!p);
  const canShip = cartProducts.length > 0 && cartProducts.every((p) => p.shipping), canPickup = cartProducts.length > 0 && cartProducts.every((p) => p.pickup);
  const effective: Fulfilment = fulfilment === "ship" && canShip ? "ship" : "pickup";
  const flatPostage = effective === "ship" ? Math.max(...cartProducts.map((p) => p.shippingCents)) : 0;
  const postage = effective === "ship" ? quote.cents ?? flatPostage : 0;
  const cartKey = JSON.stringify(cart.map((l) => [l.productId, l.qty]));
  useEffect(() => {
    if (effective !== "ship" || !/^\d{4}$/.test(address.postcode) || !address.state) return;
    const h = setTimeout(() => { fetch(`${base}/quote`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines: cart.map((l) => ({ productId: l.productId, qty: l.qty })), address: { state: address.state, postcode: address.postcode } }) }).then(async (r) => { const j = await r.json().catch(() => ({})); setQuote(r.ok ? { cents: j.shippingCents, error: "" } : { cents: null, error: j.error || "" }); }).catch(() => undefined); }, 400);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effective, address.postcode, address.state, cartKey, base]);

  function add(p: Item) {
    const s = pick[p.productId] ?? { variantId: (p.variants.find((x) => x.remaining !== 0) ?? p.variants[0]).variantId, qty: "1", dob: "" };
    setCart((c) => [...c, { productId: p.productId, variantId: s.variantId, qty: Math.max(1, Number(s.qty) || 1), dob: s.dob }]);
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const r = await fetch(`${base}/orders`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines: cart.map((l) => ({ productId: l.productId, variantId: l.variantId, qty: l.qty, dob: l.dob || undefined })), fulfilment: effective, contact: data?.viewer.signedIn ? { ...contact } : contact, address: effective === "ship" ? address : undefined, note }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Couldn't place the order");
      setDone(j.order); setCart([]);
      if (mode === "cart" && j.order?.payUrl) {
        // Stay on the domain the customer is on: use only the path of the payment link.
        let to = String(j.order.payUrl);
        try { const u = new URL(to, window.location.origin); to = `${u.pathname}${u.search}`; } catch { /* keep as is */ }
        setRedirecting(true); window.location.assign(to); return;
      }
    } catch (err) { setError(err instanceof Error ? err.message : "Couldn't place the order"); } finally { setBusy(false); }
  }

  if (!data && !error) return <div className="flex justify-center p-16"><Loader2 className="h-6 w-6 animate-spin text-slate-400" aria-label="Loading" /></div>;
  return (
    <div className="@container space-y-4">
      {mode === "cart" ? <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-black text-slate-900">Shopping cart{data?.name ? `: ${data.name}` : ""}</h1><Link href={backTo} className="text-sm font-black uppercase text-teal-700 underline">Continue shopping</Link></div> : !hideHeading && <h1 className="text-2xl font-black text-slate-900">{data?.name ?? "Shop"}: shop</h1>}
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{error}</p>}
      {redirecting && <p role="status" className="flex items-center gap-2 rounded-2xl border-2 border-slate-200 bg-white p-4 text-sm font-bold text-slate-700"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Taking you to payment…</p>}
      {done && !redirecting && <div role="status" className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">Order <b>{done.orderId}</b> placed, total {money(done.totalCents)}. {done.payMode === "online" ? <>Pay it now: <a className="underline" href={done.payUrl}>choose card, PayPal, PayID, transfer or cash</a>.</> : "Pay when you collect it or at the door."} We have emailed you the details.{done.tickets && done.tickets.length > 0 && <ul className="mt-2 list-disc pl-5">{done.tickets.map((t) => <li key={t.code}><a className="underline" href={`/ticket/${t.code}`}>Ticket: {t.label}</a></li>)}</ul>}</div>}
      {data && !data.viewer.isMember && <p className="text-xs font-semibold text-slate-500">{data.viewer.signedIn ? "Your account isn't a member of this organisation, so you'll see the non-member prices." : `Members: sign in first for member prices, ${MEMBER_DISCOUNT_PERCENT}% off merchandise and kit, and to pay through your fees.`}</p>}

      {mode === "shop" && data && sections(activePage ? data.products.filter((p) => onShopPage(p, activePage, today)) : data.products).map((sec) => (
        <details key={sec.key} open className="group rounded-2xl border-2 border-slate-100 bg-slate-50/60">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-base font-black uppercase tracking-wide text-[var(--brand-ink,#06054e)] [&::-webkit-details-marker]:hidden">
            <span>{sec.title} <span className="ml-1 rounded-full bg-white px-2 py-0.5 text-xs font-bold text-slate-500">{sec.items.length}</span></span>
            <span aria-hidden="true" className="text-slate-400 transition-transform group-open:rotate-180">▾</span>
          </summary>
          <div className="grid gap-4 p-3 pt-0 @xl:grid-cols-2">
        {sec.items.map((p) => {
          const s = pick[p.productId] ?? { variantId: (p.variants.find((x) => x.remaining !== 0) ?? p.variants[0]).variantId, qty: "1", dob: "" };
          const set = (k: string, v: string) => setPick({ ...pick, [p.productId]: { ...s, [k]: v } });
          const hasAge = p.tiers.some((t) => t.minAge !== undefined || t.maxAge !== undefined);
          const v = p.variants.find((x) => x.variantId === s.variantId) ?? p.variants[0];
          const shown = p.tiers.filter((t) => !t.variantIds || t.variantIds.includes(v.variantId));
          return (
            <section key={p.productId} className="rounded-2xl border-2 border-slate-100 bg-white p-4">
              {p.images?.length > 0 && <div className="mb-3"><PhotoStrip images={p.images} /></div>}
              <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-black text-slate-900">{p.name}</h2>{p.onSale && p.salePercent ? <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-white">Sale {p.salePercent}% off</span> : null}{(() => { const eb = activeEarlyBird(p, today); return eb ? <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-white">{EARLY_BIRD_LABELS[eb.kind]} {eb.percent}% off until {eb.until}</span> : null; })()}{p.kind !== "event" && p.gender && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-slate-600">{GENDERS.find((g) => g.value === p.gender)?.label}</span>}{p.variants.every((x) => x.remaining === 0) && <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-red-700">Sold out</span>}</div>
              {p.kind === "event" && <p className="text-xs font-bold text-slate-500">{when(p.eventDate)}{p.eventPlace ? `, ${p.eventPlace}` : ""}</p>}
              {p.description && <p className="mt-1 text-sm font-semibold text-slate-600">{p.description}</p>}
              {p.state === "not_yet" && <p className="mt-2 text-xs font-black uppercase text-amber-700">Orders open {when(p.opensAt)}</p>}
              {p.state === "open" && p.closesAt && <p className="mt-2 text-xs font-bold text-slate-500">Orders close {when(p.closesAt)}</p>}
              <ul className="mt-2 space-y-0.5 text-sm font-semibold text-slate-700">{shown.map((t) => <li key={t.tierId}>{t.label}: {(() => { const eb = activeEarlyBird(p, today), pct = eb ? eb.percent : p.onSale && p.salePercent ? p.salePercent : 0; return pct ? <><s className="text-slate-400 decoration-red-600 decoration-2">{money(t.cents)}</s> <b className="text-red-700">{money(salePrice(t.cents, pct))}</b></> : <b>{money(t.cents)}</b>; })()}{t.who !== "anyone" ? ` (${t.who})` : ""}{t.minAge !== undefined || t.maxAge !== undefined ? ` (ages ${t.minAge ?? 0}${t.maxAge !== undefined ? `-${t.maxAge}` : "+"})` : ""}{t.validTo ? ` until ${t.validTo}` : ""}</li>)}</ul>
              {p.state === "open" && !p.variants.every((x) => x.remaining === 0) && (
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div className="col-span-3">
                    <span className={labelCls}>{p.kind === "event" ? "Ticket" : "Option"}</span>
                    <TypeaheadSelect
                      ariaLabel={p.kind === "event" ? "Ticket" : "Option"}
                      placeholder="Type to search…"
                      value={v.variantId}
                      onChange={(id) => { if (id) set("variantId", id); }}
                      options={p.variants.map((x) => ({ value: x.variantId, label: x.label, disabled: x.remaining === 0, badge: stockBadge(x.remaining) }))}
                    />
                    {stockBadge(v.remaining)?.text === "Low stock" && <p className="mt-1"><span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-amber-800">Low stock</span></p>}
                  </div>
                  <div><label className={labelCls} htmlFor={`q-${p.productId}`}>How many</label><input id={`q-${p.productId}`} type="number" min={1} max={p.maxPerOrder} className={inputCls} value={s.qty} onChange={(e) => set("qty", e.target.value)} /></div>
                  {hasAge && <div className="col-span-2"><label className={labelCls} htmlFor={`a-${p.productId}`}>Date of birth of the person</label><input id={`a-${p.productId}`} type="date" max={today} className={inputCls} value={s.dob} onChange={(e) => set("dob", e.target.value)} /></div>}
                  <button type="button" onClick={() => add(p)} disabled={v.remaining === 0} className="col-span-3 rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Add to order</button>
                </div>)}
            </section>);
        })}
          </div>
        </details>
      ))}
      {mode === "shop" && data && data.products.length === 0 && <p className="text-sm font-semibold text-slate-600">Nothing is on sale right now.</p>}

      {mode === "shop" && cart.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-slate-200 bg-white p-4">
          <p className="text-sm font-black text-slate-900">{cart.reduce((n, l) => n + l.qty, 0)} item{cart.reduce((n, l) => n + l.qty, 0) === 1 ? "" : "s"} in your cart{memberOff > 0 ? <span className="ml-2 font-semibold text-emerald-800">(includes member discount)</span> : null}</p>
          <button type="button" onClick={() => { try { sessionStorage.setItem(returnKey, window.location.pathname); } catch { /* ignore */ } router.push(cartPath); }} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-5 py-2.5 text-sm font-black text-white">Proceed to Cart</button>
        </div>)}
      {mode === "cart" && cartLoaded && cart.length === 0 && !done && <div className="rounded-2xl border-2 border-slate-100 bg-white p-6 text-center"><p className="text-sm font-semibold text-slate-600">Your cart is empty.</p><BackLink href={`/shop/${scopeType}/${scopeId}`}>Back to the shop</BackLink></div>}
      {mode === "cart" && cart.length > 0 && (
        <form onSubmit={submit} className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4">
          <h2 className="text-lg font-black text-slate-900">Your cart</h2>
          <ul className="space-y-1 text-sm font-semibold">{cart.map((l, i) => { const p = byId.get(l.productId)!, t = priceOf(l), a = amountsOf(l); return <li key={i} className="flex justify-between gap-2"><span>{<input type="number" min={1} max={p.maxPerOrder} aria-label={`How many ${p.name}`} className="mr-1.5 w-14 rounded-lg border-2 border-slate-200 px-1.5 py-0.5 text-sm font-bold" value={l.qty} onChange={(e) => setCart(cart.map((x, j) => (j === i ? { ...x, qty: Math.min(p.maxPerOrder, Math.max(1, Math.round(Number(e.target.value)) || 1)) } : x)))} />} x {p.name} ({p.variants.find((v) => v.variantId === l.variantId)?.label}){t ? `, ${t.label}` : ""}{a && a.salePercent > 0 && !a.earlyBird && <span className="ml-1.5 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-black uppercase text-red-700">{a.salePercent}% off sale</span>}{a?.earlyBird && <span className="ml-1.5 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-black uppercase text-red-700">{EARLY_BIRD_LABELS[a.earlyBird.kind]} {a.earlyBird.percent}% off</span>}</span><span className="flex gap-3">{a ? <span>{(a.salePercent > 0 || a.earlyBird) && <s className="mr-1.5 text-slate-400 decoration-red-600 decoration-2">{money(a.listUnitCents * l.qty)}</s>}{money(a.unitCents * l.qty)}</span> : <span className="text-red-700">no price for you</span>}<button type="button" className="text-xs font-black uppercase text-red-700 underline" onClick={() => setCart(cart.filter((_, j) => j !== i))}>Remove</button></span></li>; })}
            {memberOff > 0 && <li className="flex justify-between gap-2 text-emerald-800"><span>Member discount ({MEMBER_DISCOUNT_PERCENT}%)</span><span>-{money(memberOff)}</span></li>}</ul>
          {effective === "ship" && <p className="flex justify-between text-sm font-semibold"><span>Postage{quote.cents === null ? " (estimate until you enter your state and postcode)" : ""}</span><span>{money(postage)}</span></p>}
          {quote.error && effective === "ship" && <p role="alert" className="text-sm font-bold text-red-700">{quote.error}</p>}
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
          <button type="submit" disabled={busy || redirecting || cart.some((l) => !priceOf(l))} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-5 py-2.5 text-sm font-black text-white disabled:opacity-50">{busy ? "Please wait…" : "Proceed to Payment"}</button>
        </form>)}
    </div>
  );
}
