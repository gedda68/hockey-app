"use client";

// Shop admin: merchandise and event products (sizes/tickets with stock, price tiers, order windows, pickup/postage) and orders.

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Download } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { CATEGORIES } from "@/lib/finance/books";
import type { Order } from "@/lib/shop/server";

type TierF = { tierId?: string; label: string; price: string; who: string; minAge: string; maxAge: string; validFrom: string; validTo: string };
type VarF = { variantId?: string; label: string; limit: string };
interface Form { kind: "merch" | "event"; name: string; description: string; active: boolean; gstCode: "GST" | "FRE"; categoryId: string; payMode: "online" | "on_pickup"; variants: VarF[]; tiers: TierF[]; opensAt: string; closesAt: string; eventDate: string; eventPlace: string; pickup: boolean; shipping: boolean; shippingFee: string; maxPerOrder: string }
interface ProductRow { productId: string; name: string; kind: string; active: boolean; variants: { variantId: string; label: string; limit: number | null; sold: number | null; remaining: number | null }[]; tiers: { tierId: string; label: string; cents: number; who: string; minAge?: number; maxAge?: number; validFrom?: string; validTo?: string }[]; [k: string]: unknown }

const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";
const labelCls = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-500";
const card = "rounded-2xl border-2 border-slate-100 bg-white p-5";
const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const local = (iso?: unknown) => { if (!iso) return ""; const d = new Date(String(iso)); return Number.isNaN(d.getTime()) ? "" : new Date(d.getTime() + 10 * 3600_000).toISOString().slice(0, 16); }; // Brisbane wall-clock for the date-time input
const fromLocal = (s: string) => (s ? new Date(`${s}:00+10:00`).toISOString() : "");
const blank = (kind: "merch" | "event"): Form => ({ kind, name: "", description: "", active: true, gstCode: "GST", categoryId: kind === "event" ? "inc-fundraising" : "inc-merchandise", payMode: "online", variants: [{ label: kind === "event" ? "Ticket" : "Standard", limit: "" }], tiers: [{ label: "Price", price: "", who: "anyone", minAge: "", maxAge: "", validFrom: "", validTo: "" }], opensAt: "", closesAt: "", eventDate: "", eventPlace: "", pickup: true, shipping: false, shippingFee: "", maxPerOrder: "10" });

async function call(url: string, method = "GET", body?: unknown) {
  const r = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Failed");
  return d;
}

function Shop() {
  const qs = useSearchParams();
  const [scope, setScope] = useState<{ type: "club" | "association"; id: string } | null>(() => { const t = qs.get("scope"), id = qs.get("id"); return (t === "club" || t === "association") && id ? { type: t, id } : null; });
  const [typed, setTyped] = useState({ type: "club", id: "" });
  const [tab, setTab] = useState<"products" | "orders">("products");
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [totals, setTotals] = useState<{ product: string; option: string; qty: number }[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (scope) return;
    fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)).then((d) => {
      const u = d?.user as { clubId?: string | null; associationId?: string | null } | undefined;
      if (u?.clubId) setScope({ type: "club", id: u.clubId }); else if (u?.associationId) setScope({ type: "association", id: u.associationId });
    }).catch(() => undefined);
  }, [scope]);

  const base = scope ? `/api/admin/shop/${scope.type}/${encodeURIComponent(scope.id)}` : "";
  const load = useCallback(async () => {
    if (!base) return;
    try { setError(""); const [p, o, t] = await Promise.all([call(`${base}/products`), call(`${base}/orders`), call(`${base}/orders?format=totals`)]); setProducts(p.products); setOrders(o.orders); setTotals(t.totals); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't load"); }
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  function edit(p: ProductRow) {
    const g = p as unknown as Record<string, unknown>;
    setEditing(p.productId);
    setForm({ kind: p.kind === "event" ? "event" : "merch", name: String(p.name), description: String(g.description ?? ""), active: p.active, gstCode: g.gstCode === "FRE" ? "FRE" : "GST", categoryId: String(g.categoryId), payMode: g.payMode === "on_pickup" ? "on_pickup" : "online", variants: p.variants.map((v) => ({ variantId: v.variantId, label: v.label, limit: v.limit === null ? "" : String(v.limit) })), tiers: p.tiers.map((t) => ({ tierId: t.tierId, label: t.label, price: (t.cents / 100).toFixed(2), who: t.who, minAge: t.minAge === undefined ? "" : String(t.minAge), maxAge: t.maxAge === undefined ? "" : String(t.maxAge), validFrom: t.validFrom ?? "", validTo: t.validTo ?? "",})), opensAt: local(g.opensAt), closesAt: local(g.closesAt), eventDate: local(g.eventDate), eventPlace: String(g.eventPlace ?? ""), pickup: g.pickup !== false, shipping: g.shipping === true, shippingFee: ((Number(g.shippingCents) || 0) / 100).toFixed(2), maxPerOrder: String(g.maxPerOrder ?? 10) });
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!form) return; setBusy(true);
    try {
      const body = { ...form, opensAt: fromLocal(form.opensAt), closesAt: fromLocal(form.closesAt), eventDate: fromLocal(form.eventDate), tiers: form.tiers.map((t) => ({ ...t, price: Number(t.price) })) };
      if (editing) await call(`${base}/products?productId=${encodeURIComponent(editing)}`, "PUT", body); else await call(`${base}/products`, "POST", body);
      toast.success("Saved"); setForm(null); setEditing(null); await load();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Couldn't save"); } finally { setBusy(false); }
  }
  async function act(orderId: string, action: string, method?: string) {
    try { await call(`${base}/orders`, "PATCH", { orderId, action, method }); toast.success("Updated"); await load(); } catch (err) { toast.error(err instanceof Error ? err.message : "Couldn't update"); }
  }

  if (!scope) return (
    <div className={`${card} mx-auto max-w-md space-y-3`}>
      <div><label className={labelCls} htmlFor="sh-type">Type</label><select id="sh-type" className={inputCls} value={typed.type} onChange={(e) => setTyped({ ...typed, type: e.target.value })}><option value="club">Club</option><option value="association">Association</option></select></div>
      <div><label className={labelCls} htmlFor="sh-id">Club or association id</label><input id="sh-id" className={inputCls} value={typed.id} onChange={(e) => setTyped({ ...typed, id: e.target.value })} /></div>
      <button type="button" disabled={!typed.id.trim()} onClick={() => setScope({ type: typed.type as "club" | "association", id: typed.id.trim() })} className="rounded-xl bg-[#06054e] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Open shop</button>
    </div>
  );

  const up = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  return (
    <div className="space-y-4">
      <p className="text-sm font-semibold text-slate-600">Public shop: <a className="font-black text-teal-700 underline" href={`/shop/${scope.type}/${encodeURIComponent(scope.id)}`} target="_blank" rel="noreferrer">/shop/{scope.type}/{scope.id}</a>. Link to it from your website or share it with members.</p>
      <div role="tablist" className="flex gap-2">{(["products", "orders"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-xl px-4 py-2 text-sm font-black ${tab === t ? "bg-[#06054e] text-white" : "border-2 border-slate-200 bg-white text-slate-700"}`}>{t === "products" ? "Products and events" : `Orders (${orders.filter((o) => o.status === "awaiting_payment").length} to pay)`}</button>)}</div>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{error}</p>}

      {tab === "products" && !form && <>
        <div className="flex gap-2"><button className="rounded-xl bg-[#06054e] px-4 py-2.5 text-sm font-black text-white" onClick={() => { setEditing(null); setForm(blank("merch")); }}>Add merchandise</button><button className="rounded-xl border-2 border-[#06054e] px-4 py-2.5 text-sm font-black text-[#06054e]" onClick={() => { setEditing(null); setForm(blank("event")); }}>Add an event</button></div>
        {products.map((p) => <div key={p.productId} className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-black">{p.name} <span className="text-xs font-bold uppercase text-slate-400">{p.kind === "event" ? "event" : "merchandise"}{p.active ? "" : ", off"}</span></h2><div className="flex gap-3 text-xs font-black uppercase"><button className="underline" onClick={() => edit(p)}>Edit</button>{p.active && <button className="text-red-700 underline" onClick={async () => { if (window.confirm("Switch this off? Existing orders are kept.")) { await call(`${base}/products?productId=${encodeURIComponent(p.productId)}`, "DELETE"); await load(); } }}>Switch off</button>}</div></div>
          <p className="mt-1 text-sm font-semibold text-slate-600">{p.variants.map((v) => `${v.label}${v.sold !== null ? ` (${v.sold} sold, ${v.remaining} left)` : ""}`).join(", ")}</p>
          <p className="text-sm font-semibold text-slate-500">{p.tiers.map((t) => `${t.label} ${money(t.cents)}`).join(", ")}</p>
        </div>)}
        {products.length === 0 && <p className="text-sm font-semibold text-slate-500">Nothing yet. Add some merchandise, or an event such as a club dinner.</p>}
      </>}

      {tab === "products" && form && (
        <form onSubmit={save} className={`${card} space-y-4`}>
          <h2 className="text-base font-black">{editing ? "Edit" : form.kind === "event" ? "New event" : "New merchandise"}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={labelCls} htmlFor="p-name">Name</label><input id="p-name" required maxLength={120} className={inputCls} value={form.name} onChange={(e) => up("name", e.target.value)} /></div>
            <div><label className={labelCls} htmlFor="p-cat">Counts as income</label><select id="p-cat" className={inputCls} value={form.categoryId} onChange={(e) => up("categoryId", e.target.value)}>{CATEGORIES.filter((c) => c.direction === "income").map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
            <div className="sm:col-span-2"><label className={labelCls} htmlFor="p-desc">Description</label><textarea id="p-desc" maxLength={2000} rows={2} className={inputCls} value={form.description} onChange={(e) => up("description", e.target.value)} /></div>
            {form.kind === "event" && <><div><label className={labelCls} htmlFor="p-date">Event date and time</label><input id="p-date" type="datetime-local" required className={inputCls} value={form.eventDate} onChange={(e) => up("eventDate", e.target.value)} /></div><div><label className={labelCls} htmlFor="p-place">Where</label><input id="p-place" className={inputCls} value={form.eventPlace} onChange={(e) => up("eventPlace", e.target.value)} /></div></>}
            <div><label className={labelCls} htmlFor="p-open">Orders open (optional)</label><input id="p-open" type="datetime-local" className={inputCls} value={form.opensAt} onChange={(e) => up("opensAt", e.target.value)} /></div>
            <div><label className={labelCls} htmlFor="p-close">Orders close (optional)</label><input id="p-close" type="datetime-local" className={inputCls} value={form.closesAt} onChange={(e) => up("closesAt", e.target.value)} /></div>
            <div><label className={labelCls} htmlFor="p-gst">GST</label><select id="p-gst" className={inputCls} value={form.gstCode} onChange={(e) => up("gstCode", e.target.value as "GST" | "FRE")}><option value="GST">Prices include GST</option><option value="FRE">GST-free</option></select></div>
            <div><label className={labelCls} htmlFor="p-pay">How members pay</label><select id="p-pay" className={inputCls} value={form.payMode} onChange={(e) => up("payMode", e.target.value as "online" | "on_pickup")}><option value="online">Added to their fees (card)</option><option value="on_pickup">When they collect it or at the door</option></select></div>
          </div>
          <p className="text-xs font-semibold text-slate-500">Non-members and people who aren&apos;t signed in always pay when they collect it or at the door.</p>

          <fieldset className="space-y-2"><legend className="text-sm font-black uppercase text-slate-700">{form.kind === "event" ? "Ticket types" : "Sizes and options"}, with how many you have (empty = no limit)</legend>
            {form.variants.map((v, i) => <div key={i} className="flex gap-2"><input aria-label="Name" className={inputCls} placeholder="Name" value={v.label} onChange={(e) => up("variants", form.variants.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} /><input aria-label="How many available" type="number" min={0} className={`${inputCls} max-w-32`} placeholder="No limit" value={v.limit} onChange={(e) => up("variants", form.variants.map((x, j) => (j === i ? { ...x, limit: e.target.value } : x)))} />{form.variants.length > 1 && <button type="button" className="text-xs font-black uppercase text-red-700 underline" onClick={() => up("variants", form.variants.filter((_, j) => j !== i))}>Remove</button>}</div>)}
            <button type="button" className="text-xs font-black uppercase text-teal-700 underline" onClick={() => up("variants", [...form.variants, { label: "", limit: "" }])}>Add another</button></fieldset>

          <fieldset className="space-y-2"><legend className="text-sm font-black uppercase text-slate-700">Prices (a buyer gets the cheapest one that applies to them)</legend>
            {form.tiers.map((t, i) => { const s = (patch: Partial<TierF>) => up("tiers", form.tiers.map((x, j) => (j === i ? { ...x, ...patch } : x))); return (
              <div key={i} className="grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-6">
                <div className="sm:col-span-2"><label className={labelCls}>Name</label><input className={inputCls} placeholder="e.g. Early bird member" value={t.label} onChange={(e) => s({ label: e.target.value })} /></div>
                <div><label className={labelCls}>Price ($)</label><input type="number" step="0.01" min="0" className={inputCls} value={t.price} onChange={(e) => s({ price: e.target.value })} /></div>
                <div><label className={labelCls}>Who</label><select className={inputCls} value={t.who} onChange={(e) => s({ who: e.target.value })}><option value="anyone">Anyone</option><option value="members">Members</option><option value="non-members">Non-members</option></select></div>
                <div><label className={labelCls}>Age from</label><input type="number" min="0" className={inputCls} value={t.minAge} onChange={(e) => s({ minAge: e.target.value })} /></div>
                <div><label className={labelCls}>Age to</label><input type="number" min="0" className={inputCls} value={t.maxAge} onChange={(e) => s({ maxAge: e.target.value })} /></div>
                <div className="sm:col-span-2"><label className={labelCls}>Available from</label><input type="date" className={inputCls} value={t.validFrom} onChange={(e) => s({ validFrom: e.target.value })} /></div>
                <div className="sm:col-span-2"><label className={labelCls}>Until (early bird end)</label><input type="date" className={inputCls} value={t.validTo} onChange={(e) => s({ validTo: e.target.value })} /></div>
                {form.tiers.length > 1 && <button type="button" className="self-end text-xs font-black uppercase text-red-700 underline" onClick={() => up("tiers", form.tiers.filter((_, j) => j !== i))}>Remove</button>}
              </div>); })}
            <button type="button" className="text-xs font-black uppercase text-teal-700 underline" onClick={() => up("tiers", [...form.tiers, { label: "", price: "", who: "anyone", minAge: "", maxAge: "", validFrom: "", validTo: "" }])}>Add a price</button>
            <p className="text-xs font-semibold text-slate-500">Age-based prices ask the buyer for the age of each person. A family ticket is just a ticket type with its own price.</p></fieldset>

          {form.kind === "merch" && <div className="grid gap-3 sm:grid-cols-4">
            <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={form.pickup} onChange={(e) => up("pickup", e.target.checked)} /> Can be collected</label>
            <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={form.shipping} onChange={(e) => up("shipping", e.target.checked)} /> Can be posted</label>
            {form.shipping && <div><label className={labelCls} htmlFor="p-ship">Postage per order ($)</label><input id="p-ship" type="number" step="0.01" min="0" className={inputCls} value={form.shippingFee} onChange={(e) => up("shippingFee", e.target.value)} /></div>}
            <div><label className={labelCls} htmlFor="p-max">Most per order</label><input id="p-max" type="number" min="1" max="50" className={inputCls} value={form.maxPerOrder} onChange={(e) => up("maxPerOrder", e.target.value)} /></div></div>}
          <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={form.active} onChange={(e) => up("active", e.target.checked)} /> On sale</label>
          <div className="flex gap-2"><button type="submit" disabled={busy} className="rounded-xl bg-[#06054e] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Save</button><button type="button" className="rounded-xl border-2 border-slate-300 px-4 py-2.5 text-sm font-black text-slate-700" onClick={() => { setForm(null); setEditing(null); }}>Cancel</button></div>
        </form>)}

      {tab === "orders" && <>
        <div className="flex flex-wrap gap-2"><a className="inline-flex items-center gap-2 rounded-xl bg-[#06054e] px-4 py-2.5 text-sm font-black text-white" href={`${base}/orders?format=csv`}><Download className="h-4 w-4" aria-hidden /> Pick list (CSV)</a></div>
        {totals.length > 0 && <div className={card}><h2 className="mb-2 text-sm font-black uppercase text-slate-700">Totals to order or prepare</h2><ul className="text-sm font-semibold">{totals.map((t, i) => <li key={i}>{t.qty} x {t.product} ({t.option})</li>)}</ul></div>}
        {orders.map((o) => <div key={o.orderId} className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-black">{o.orderId} <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs uppercase">{o.status.replace("_", " ")}</span></h2><span className="text-sm font-black">{money(o.totalCents)}</span></div>
          <p className="text-sm font-semibold text-slate-600">{o.buyer.name}, {o.buyer.email}{o.buyer.phone ? `, ${o.buyer.phone}` : ""}{o.buyer.isMember ? " (member)" : ""}. {o.fulfilment === "ship" && o.address ? `Post to ${o.address.name}, ${o.address.line1}, ${o.address.suburb} ${o.address.state} ${o.address.postcode}.` : "Collect."} Pays {o.payMode === "online" ? "online" : "on pickup"}.</p>
          <ul className="text-sm font-semibold text-slate-700">{o.lines.map((l, i) => <li key={i}>{l.qty} x {l.productName} ({l.variantLabel}, {l.tierLabel}{l.age !== undefined ? `, age ${l.age}` : ""})</li>)}</ul>
          {o.note && <p className="text-xs font-semibold text-slate-500">Note: {o.note}</p>}
          <div className="mt-2 flex flex-wrap gap-3 text-xs font-black uppercase">
            {o.status === "awaiting_payment" && (["cash", "bank transfer", "card"] as const).map((m) => <button key={m} className="underline" onClick={() => act(o.orderId, "paid", m)}>Paid ({m})</button>)}
            {(o.status === "awaiting_payment" || o.status === "paid") && <button className="underline" onClick={() => act(o.orderId, "fulfilled")}>{o.status === "awaiting_payment" ? "Collected and paid" : "Collected / checked in"}</button>}
            {o.status === "awaiting_payment" && <button className="text-red-700 underline" onClick={() => { if (window.confirm("Cancel this order and return the stock?")) void act(o.orderId, "cancelled"); }}>Cancel</button>}
            {(o.status === "paid" || o.status === "fulfilled") && <button className="text-red-700 underline" onClick={() => { if (window.confirm("Refund this order in full? Card and PayPal payments go back to the buyer automatically. For cash, PayID or transfer you must pay them back yourself.")) void act(o.orderId, "refunded"); }}>Refund</button>}
          </div>
        </div>)}
        {orders.length === 0 && <p className="text-sm font-semibold text-slate-500">No orders yet.</p>}
      </>}
    </div>
  );
}

export default function ShopAdminPage() {
  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Finance" title="Shop and events" subtitle="Merchandise and event tickets, with sizes, stock, member and non-member prices, and orders." />
      <div className="mx-auto max-w-5xl px-4 py-6"><Suspense fallback={null}><Shop /></Suspense></div>
    </div>
  );
}
