"use client";
/* eslint-disable @next/next/no-img-element -- photos and QR codes come from our own API, not a static asset */

// Shop admin: merchandise and event products (sizes/tickets with stock, price tiers, order windows, pickup/postage) and orders.

import { askConfirm } from "@/lib/ui/dialogs";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Download } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { CATEGORIES } from "@/lib/finance/books";
import TypeaheadSelect from "@/components/ui/TypeaheadSelect";
import { GENDERS, type Gender } from "@/lib/shop/rules";
import type { Order } from "@/lib/shop/server";

type TierF = { tierId?: string; label: string; price: string; who: string; minAge: string; maxAge: string; validFrom: string; validTo: string };
type VarF = { variantId?: string; label: string; limit: string };
interface Form { kind: "merch" | "event"; name: string; description: string; active: boolean; gstCode: "GST" | "FRE"; categoryId: string; onSale: boolean; salePercent: string; earlySuper: { percent: string; until: string }; earlyBird: { percent: string; until: string }; gender: Gender; payMode: "online" | "on_pickup"; variants: VarF[]; tiers: TierF[]; opensAt: string; closesAt: string; eventDate: string; eventPlace: string; pickup: boolean; shipping: boolean; shippingFee: string; maxPerOrder: string; images: { imageId: string; alt: string }[]; weightGrams: string; pageIds: string[] | null }
interface ProductRow { productId: string; name: string; kind: string; active: boolean; variants: { variantId: string; label: string; limit: number | null; sold: number | null; remaining: number | null }[]; tiers: { tierId: string; label: string; cents: number; who: string; minAge?: number; maxAge?: number; validFrom?: string; validTo?: string }[]; [k: string]: unknown }

const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";
const labelCls = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-500";
const card = "rounded-2xl border-2 border-slate-100 bg-white p-5";
const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const local = (iso?: unknown) => { if (!iso) return ""; const d = new Date(String(iso)); return Number.isNaN(d.getTime()) ? "" : new Date(d.getTime() + 10 * 3600_000).toISOString().slice(0, 16); }; // Brisbane wall-clock for the date-time input
const fromLocal = (s: string) => (s ? new Date(`${s}:00+10:00`).toISOString() : "");
const ebOf = (g: Record<string, unknown>, kind: string) => { const e = ((g.earlyBirds as { kind: string; percent: number; until: string }[] | undefined) ?? []).find((x) => x.kind === kind); return { percent: e ? String(e.percent) : "", until: e?.until ?? "" }; };
const blank = (kind: "merch" | "event"): Form => ({ kind, name: "", description: "", active: true, gstCode: "GST", categoryId: kind === "event" ? "inc-fundraising" : "inc-merchandise", onSale: false, salePercent: "", earlySuper: { percent: "", until: "" }, earlyBird: { percent: "", until: "" }, gender: "unisex", payMode: "online", variants: [{ label: kind === "event" ? "Ticket" : "Standard", limit: "" }], tiers: [{ label: "Price", price: "", who: "anyone", minAge: "", maxAge: "", validFrom: "", validTo: "" }], opensAt: "", closesAt: "", eventDate: "", eventPlace: "", pickup: true, shipping: false, shippingFee: "", maxPerOrder: "10", images: [], weightGrams: "", pageIds: null });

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
  const [tab, setTab] = useState<"products" | "orders" | "postage" | "tickets">("products");
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [totals, setTotals] = useState<{ product: string; option: string; qty: number }[]>([]);
  const [pages, setPages] = useState<{ id: string; label: string }[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [zones, setZones] = useState<{ label: string; states: string; perExtraKg: string; bands: { upToGrams: string; price: string }[] }[]>([]);
  const [ausPost, setAusPost] = useState({ available: false, on: false, fromPostcode: "", lengthCm: "30", widthCm: "20", heightCm: "10" });
  const [door, setDoor] = useState<{ tickets: { ticketId: string; holder: string; eventName: string; variantLabel: string; tierLabel: string; status: string; codeEnd: string; age?: number }[]; counts: { total: number; in: number } }>({ tickets: [], counts: { total: 0, in: 0 } });
  const [scan, setScan] = useState("");
  const [verdict, setVerdict] = useState<{ tone: "ok" | "warn" | "bad"; text: string } | null>(null);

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
    try { setError(""); const [p, o, t, po, tk] = await Promise.all([call(`${base}/products`), call(`${base}/orders`), call(`${base}/orders?format=totals`), call(`${base}/postage`), call(`${base}/tickets`)]); setProducts(p.products); setPages(Array.isArray(p.pages) ? p.pages : []); setOrders(o.orders); setTotals(t.totals); setDoor(tk);
      setZones((po.zones as { label: string; states: string[]; perExtraKgCents?: number; bands: { upToGrams: number; cents: number }[] }[]).map((z) => ({ label: z.label, states: z.states.join(", "), perExtraKg: z.perExtraKgCents ? (z.perExtraKgCents / 100).toFixed(2) : "", bands: z.bands.map((b) => ({ upToGrams: String(b.upToGrams), price: (b.cents / 100).toFixed(2) })) })));
      setAusPost({ available: po.auspostAvailable, on: !!po.auspost, fromPostcode: po.auspost?.fromPostcode ?? "", lengthCm: String(po.auspost?.lengthCm ?? 30), widthCm: String(po.auspost?.widthCm ?? 20), heightCm: String(po.auspost?.heightCm ?? 10) }); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't load"); }
    finally { setLoaded(true); }
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  function edit(p: ProductRow) {
    const g = p as unknown as Record<string, unknown>;
    setEditing(p.productId);
    setForm({ kind: p.kind === "event" ? "event" : "merch", name: String(p.name), description: String(g.description ?? ""), active: p.active, gstCode: g.gstCode === "FRE" ? "FRE" : "GST", categoryId: String(g.categoryId), onSale: g.onSale === true, salePercent: g.salePercent ? String(g.salePercent) : "", earlySuper: ebOf(g, "super"), earlyBird: ebOf(g, "early"), gender: g.gender === "male" || g.gender === "female" ? g.gender : "unisex", payMode: g.payMode === "on_pickup" ? "on_pickup" : "online", variants: p.variants.map((v) => ({ variantId: v.variantId, label: v.label, limit: v.limit === null ? "" : String(v.limit) })), tiers: p.tiers.map((t) => ({ tierId: t.tierId, label: t.label, price: (t.cents / 100).toFixed(2), who: t.who, minAge: t.minAge === undefined ? "" : String(t.minAge), maxAge: t.maxAge === undefined ? "" : String(t.maxAge), validFrom: t.validFrom ?? "", validTo: t.validTo ?? "",})), opensAt: local(g.opensAt), closesAt: local(g.closesAt), eventDate: local(g.eventDate), eventPlace: String(g.eventPlace ?? ""), pickup: g.pickup !== false, shipping: g.shipping === true, shippingFee: ((Number(g.shippingCents) || 0) / 100).toFixed(2), maxPerOrder: String(g.maxPerOrder ?? 10), images: ((g.images as { imageId: string; alt: string }[] | undefined) ?? []), weightGrams: g.weightGrams ? String(g.weightGrams) : "", pageIds: Array.isArray(g.pageIds) ? (g.pageIds as string[]) : null });
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!form) return; setBusy(true);
    try {
      const ticked = form.pageIds ?? pages.map((x) => x.id);
      const body = { ...form, pageIds: pages.length > 1 && ticked.length < pages.length ? ticked : null, earlyBirds: [{ kind: "super", ...form.earlySuper }, { kind: "early", ...form.earlyBird }], opensAt: fromLocal(form.opensAt), closesAt: fromLocal(form.closesAt), eventDate: fromLocal(form.eventDate), tiers: form.tiers.map((t) => ({ ...t, price: Number(t.price) })) };
      if (editing) await call(`${base}/products?productId=${encodeURIComponent(editing)}`, "PUT", body); else await call(`${base}/products`, "POST", body);
      toast.success("Saved"); setForm(null); setEditing(null); await load();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Couldn't save"); } finally { setBusy(false); }
  }
  async function uploadPhoto(file: File) {
    try {
      // Shrink big photos in the browser first so uploads stay quick.
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement("canvas"); canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
      canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const blob: Blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't read that photo"))), "image/jpeg", 0.85));
      const fd = new FormData(); fd.append("file", blob, "photo.jpg");
      const r = await fetch(`${base}/images`, { method: "POST", credentials: "include", body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Upload failed");
      setForm((f) => (f ? { ...f, images: [...f.images, { imageId: d.imageId, alt: "" }].slice(0, 6) } : f));
    } catch (err) { toast.error(err instanceof Error ? err.message : "Upload failed"); }
  }
  async function savePostage(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      await call(`${base}/postage`, "PUT", { zones: zones.map((z) => ({ label: z.label, states: z.states, perExtraKg: z.perExtraKg === "" ? undefined : Number(z.perExtraKg), bands: z.bands.map((b) => ({ upToGrams: Number(b.upToGrams), price: Number(b.price) })) })), auspost: ausPost.on ? { fromPostcode: ausPost.fromPostcode, lengthCm: ausPost.lengthCm, widthCm: ausPost.widthCm, heightCm: ausPost.heightCm } : null });
      toast.success("Saved"); await load();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Couldn't save"); } finally { setBusy(false); }
  }
  async function checkIn(code: string, action?: string) {
    try {
      const r = await fetch(`${base}/tickets`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, action }) });
      const d = await r.json().catch(() => ({}));
      if (r.status === 404) setVerdict({ tone: "bad", text: "Ticket not found for this organisation." });
      else if (d.result === "undone") setVerdict({ tone: "warn", text: `${d.holder} put back to not arrived.` });
      else if (d.result === "already") setVerdict({ tone: "bad", text: `Already used${d.at ? ` at ${new Date(d.at).toLocaleTimeString("en-AU")}` : ""}: ${d.holder ?? ""}.` });
      else if (d.result === "void") setVerdict({ tone: "bad", text: "This ticket is no longer valid (cancelled or refunded)." });
      else if (d.result === "ok") setVerdict({ tone: d.unpaid || d.checkAge ? "warn" : "ok", text: `${d.holder}: ${d.ticket}.${d.unpaid ? " NOT PAID YET: take payment." : ""}${d.checkAge ? ` Check ID: date of birth given ${d.dob ?? "?"} (age ${d.age ?? "?"}).` : ""}` });
      else setVerdict({ tone: "bad", text: d.error || "Couldn't check that ticket." });
      await load();
    } catch { setVerdict({ tone: "bad", text: "Couldn't check that ticket." }); }
  }
  async function act(orderId: string, action: string, method?: string) {
    try { await call(`${base}/orders`, "PATCH", { orderId, action, method }); toast.success("Updated"); await load(); } catch (err) { toast.error(err instanceof Error ? err.message : "Couldn't update"); }
  }

  if (!scope) return (
    <div className={`${card} mx-auto max-w-md space-y-3`}>
      <div><label className={labelCls} htmlFor="sh-type">Type</label><select id="sh-type" className={inputCls} value={typed.type} onChange={(e) => setTyped({ ...typed, type: e.target.value })}><option value="club">Club</option><option value="association">Association</option></select></div>
      <div><label className={labelCls} htmlFor="sh-id">Club or association id</label><input id="sh-id" className={inputCls} value={typed.id} onChange={(e) => setTyped({ ...typed, id: e.target.value })} /></div>
      <button type="button" disabled={!typed.id.trim()} onClick={() => setScope({ type: typed.type as "club" | "association", id: typed.id.trim() })} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Open shop</button>
    </div>
  );

  const up = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  return (
    <div className="space-y-4">
      <p className="text-sm font-semibold text-slate-600">Public shop: <a className="font-black text-teal-700 underline" href={`/shop/${scope.type}/${encodeURIComponent(scope.id)}`} target="_blank" rel="noreferrer">/shop/{scope.type}/{scope.id}</a>. Link to it from your website or share it with members.</p>
      <div role="tablist" className="flex gap-2">{(["products", "orders", "postage", "tickets"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-xl px-4 py-2 text-sm font-black ${tab === t ? "bg-[var(--brand-frame,#06054e)] text-white" : "border-2 border-slate-200 bg-white text-slate-700"}`}>{t === "products" ? "Products and events" : t === "orders" ? `Orders (${orders.filter((o) => o.status === "awaiting_payment").length} to pay)` : t === "postage" ? "Postage" : "Tickets and door"}</button>)}</div>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{error}</p>}

      {tab === "products" && !form && <>
        <div className="flex gap-2"><button className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white" onClick={() => { setEditing(null); setForm(blank("merch")); }}>Add merchandise</button><button className="rounded-xl border-2 border-[var(--brand-ink,#06054e)] px-4 py-2.5 text-sm font-black text-[var(--brand-ink,#06054e)]" onClick={() => { setEditing(null); setForm(blank("event")); }}>Add an event</button></div>
        {products.map((p) => <div key={p.productId} className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-black">{p.name} <span className="text-xs font-bold uppercase text-slate-400">{p.kind === "event" ? "event" : "merchandise"}{p.active ? "" : ", off"}</span></h2><div className="flex gap-3 text-xs font-black uppercase"><button className="underline" onClick={() => edit(p)}>Edit</button>{p.active && <button className="text-red-700 underline" onClick={async () => { if ((await askConfirm("Switch this off? Existing orders are kept."))) { await call(`${base}/products?productId=${encodeURIComponent(p.productId)}`, "DELETE"); await load(); } }}>Switch off</button>}</div></div>
          <p className="mt-1 text-sm font-semibold text-slate-600">{p.variants.map((v) => `${v.label}${v.sold !== null ? ` (${v.sold} sold, ${v.remaining} left)` : ""}`).join(", ")}</p>
          <p className="text-sm font-semibold text-slate-500">{p.tiers.map((t) => `${t.label} ${money(t.cents)}`).join(", ")}</p>
        </div>)}
        {!loaded ? <p role="status" className="text-sm font-semibold text-slate-500">Loading…</p> : products.length === 0 && <p className="text-sm font-semibold text-slate-500">Nothing yet. Add some merchandise, or an event such as a club dinner.</p>}
      </>}

      {tab === "products" && form && (
        <form onSubmit={save} className={`${card} space-y-4`}>
          <h2 className="text-base font-black">{editing ? "Edit" : form.kind === "event" ? "New event" : "New merchandise"}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={labelCls} htmlFor="p-name">Name</label><input id="p-name" required maxLength={120} className={inputCls} value={form.name} onChange={(e) => up("name", e.target.value)} /></div>
            <div><span className={labelCls}>Counts as income</span><TypeaheadSelect ariaLabel="Counts as income" placeholder="Type to search…" value={form.categoryId} onChange={(v) => up("categoryId", v)} options={CATEGORIES.filter((c) => c.direction === "income").map((c) => ({ value: c.id, label: c.label }))} /></div>
            {form.kind === "merch" && <div><span className={labelCls}>Gender</span><TypeaheadSelect ariaLabel="Gender" placeholder="Type to search…" value={form.gender} onChange={(v) => { if (v) up("gender", v as Gender); }} options={GENDERS.map((g) => ({ value: g.value, label: g.label }))} /></div>}
            <div className="sm:col-span-2"><label className={labelCls} htmlFor="p-desc">Description</label><textarea id="p-desc" maxLength={2000} rows={2} className={inputCls} value={form.description} onChange={(e) => up("description", e.target.value)} /></div>
            {form.kind === "event" && <><div><label className={labelCls} htmlFor="p-date">Event date and time</label><input id="p-date" type="datetime-local" required className={inputCls} value={form.eventDate} onChange={(e) => up("eventDate", e.target.value)} /></div><div><label className={labelCls} htmlFor="p-place">Where</label><input id="p-place" className={inputCls} value={form.eventPlace} onChange={(e) => up("eventPlace", e.target.value)} /></div></>}
            <div><label className={labelCls} htmlFor="p-open">Orders open (optional)</label><input id="p-open" type="datetime-local" className={inputCls} value={form.opensAt} onChange={(e) => up("opensAt", e.target.value)} /></div>
            <div><label className={labelCls} htmlFor="p-close">Orders close (optional)</label><input id="p-close" type="datetime-local" className={inputCls} value={form.closesAt} onChange={(e) => up("closesAt", e.target.value)} /></div>
            <div><label className={labelCls} htmlFor="p-gst">GST</label><select id="p-gst" className={inputCls} value={form.gstCode} onChange={(e) => up("gstCode", e.target.value as "GST" | "FRE")}><option value="GST">Prices include GST</option><option value="FRE">GST-free</option></select></div>
            <div><label className={labelCls} htmlFor="p-pay">How members pay</label><select id="p-pay" className={inputCls} value={form.payMode} onChange={(e) => up("payMode", e.target.value as "online" | "on_pickup")}><option value="online">Added to their fees (card)</option><option value="on_pickup">When they collect it or at the door</option></select></div>
          </div>
          <p className="text-xs font-semibold text-slate-500">Non-members and people who aren&apos;t signed in always pay when they collect it or at the door.</p>

          {form.kind === "event" && <fieldset className="space-y-2 rounded-xl border-2 border-slate-100 p-3"><legend className="px-1 text-sm font-black uppercase text-slate-700">Early bird discounts</legend>
            <p className="text-xs font-semibold text-slate-500">Optional. A whole number from 1 to 100, taken off every ticket price up to and including the last day. Leave blank for none; the biggest one still running applies.</p>
            {([["Super early bird", "earlySuper"], ["Early bird", "earlyBird"]] as const).map(([label, key]) => <div key={key} className="flex flex-wrap items-end gap-3">
              <span className="w-32 text-sm font-black text-slate-800">{label}</span>
              <div><label className={labelCls} htmlFor={`p-${key}-pct`}>Discount %</label><input id={`p-${key}-pct`} inputMode="numeric" pattern="[0-9]*" maxLength={3} className={inputCls + " !w-24"} value={form[key].percent} onChange={(e) => up(key, { ...form[key], percent: e.target.value.replace(/\D/g, "") })} /></div>
              <div><label className={labelCls} htmlFor={`p-${key}-until`}>Last day</label><input id={`p-${key}-until`} type="date" className={inputCls} value={form[key].until} onChange={(e) => up(key, { ...form[key], until: e.target.value })} /></div>
            </div>)}
          </fieldset>}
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

          <fieldset className="space-y-2"><legend className="text-sm font-black uppercase text-slate-700">Photos (up to 6)</legend>
            <div className="flex flex-wrap gap-3">{form.images.map((im, i) => <div key={im.imageId} className="w-32 space-y-1"><div className="relative"><img src={`/api/public/shop-images/${im.imageId}`} alt={im.alt || "Product photo"} className="h-24 w-32 rounded-xl object-cover" />{i === 0 && form.images.length > 1 && <span aria-label={`${form.images.length} photos`} className="pointer-events-none absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-[11px] font-black text-white">{form.images.length}</span>}</div><input aria-label={`Describe photo ${i + 1}`} className={inputCls} placeholder="Describe it" value={im.alt} maxLength={120} onChange={(e) => up("images", form.images.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))} /><div className="flex gap-2 text-xs font-black uppercase">{i > 0 && <button type="button" className="underline" onClick={() => up("images", form.images.map((x, j, a) => (j === i - 1 ? a[i] : j === i ? a[i - 1] : x)))}>Earlier</button>}<button type="button" className="text-red-700 underline" onClick={() => up("images", form.images.filter((_, j) => j !== i))}>Remove</button></div></div>)}</div>
            {form.images.length < 6 && <div>
              <label htmlFor="p-photo" className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black uppercase tracking-wide text-white shadow hover:opacity-90 focus-within:ring-4 focus-within:ring-teal-300">
                <span aria-hidden="true" className="text-lg leading-none">＋</span> Add a photo
                <input id="p-photo" type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadPhoto(file); e.target.value = ""; }} />
              </label>
              <span className="ml-3 text-xs font-bold text-slate-500">{form.images.length} of 6 added</span>
            </div>}
            <p className="text-xs font-semibold text-slate-500">The first photo is the main one. Large photos are shrunk before they are uploaded.</p></fieldset>
          {form.kind === "merch" && <div className="grid gap-3 sm:grid-cols-5">
            <div><label className={labelCls} htmlFor="p-wt">Weight of one (grams)</label><input id="p-wt" type="number" min="0" max="30000" className={inputCls} value={form.weightGrams} onChange={(e) => up("weightGrams", e.target.value)} /></div>
            <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={form.pickup} onChange={(e) => up("pickup", e.target.checked)} /> Can be collected</label>
            <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={form.shipping} onChange={(e) => up("shipping", e.target.checked)} /> Can be posted</label>
            {form.shipping && <div><label className={labelCls} htmlFor="p-ship">Flat postage if no rates are set ($)</label><input id="p-ship" type="number" step="0.01" min="0" className={inputCls} value={form.shippingFee} onChange={(e) => up("shippingFee", e.target.value)} /></div>}
            <div><label className={labelCls} htmlFor="p-max">Most per order</label><input id="p-max" type="number" min="1" max="50" className={inputCls} value={form.maxPerOrder} onChange={(e) => up("maxPerOrder", e.target.value)} /></div></div>}
          {form.kind === "merch" && <div className="rounded-xl border-2 border-slate-100 p-3">
              <label className="flex items-center gap-2 text-sm font-black text-slate-800"><input type="checkbox" checked={form.onSale} onChange={(e) => up("onSale", e.target.checked)} /> On sale (take a % off this item)</label>
              {form.onSale && <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className={labelCls + " !mb-0"} htmlFor="p-salepct">Discount %</label>
                <input id="p-salepct" inputMode="numeric" pattern="[0-9]*" maxLength={3} className={inputCls + " !w-24"} value={form.salePercent} onChange={(e) => up("salePercent", e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="10" required />
                <span className="text-xs font-semibold text-slate-500">Whole number, 1 to 100. Taken off every price of this item; the old price is crossed out on the shop.{(() => { const n = Number(form.salePercent), first = Number(form.tiers[0]?.price); return n >= 1 && n <= 100 && first > 0 ? ` e.g. $${first.toFixed(2)} becomes $${(Math.round(first * 100 * (100 - n) / 100) / 100).toFixed(2)}.` : ""; })()}</span>
              </div>}
          </div>}
          {pages.length > 1 && (
            <fieldset className="rounded-2xl border-2 border-slate-100 p-3">
              <legend className="px-1 text-xs font-black uppercase tracking-wide text-slate-500">Show on these shop pages</legend>
              <p className="mb-2 text-xs font-semibold text-slate-500">The shop page on the club website has these buttons. Tick where this item should appear; untick to hide it there. Items on sale, or with an early-bird price still running, also show on the main shop page automatically until the sale or early bird ends.</p>
              <div className="flex flex-wrap gap-4">
                {pages.map((pg) => {
                  const cur = form.pageIds ?? pages.map((x) => x.id);
                  return (
                    <label key={pg.id} className="flex items-center gap-2 text-sm font-bold">
                      <input type="checkbox" checked={cur.includes(pg.id)} onChange={(e) => up("pageIds", e.target.checked ? [...cur, pg.id] : cur.filter((x) => x !== pg.id))} /> {pg.label}
                    </label>
                  );
                })}
              </div>
              {(form.pageIds ?? pages).length === 0 && <p className="mt-2 text-xs font-bold text-amber-700">Not shown on any page, so customers won’t see it.</p>}
            </fieldset>
          )}
          <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={form.active} onChange={(e) => up("active", e.target.checked)} /> Listed in the shop (untick to hide it)</label>
          <div className="flex gap-2"><button type="submit" disabled={busy} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Save</button><button type="button" className="rounded-xl border-2 border-slate-300 px-4 py-2.5 text-sm font-black text-slate-700" onClick={() => { setForm(null); setEditing(null); }}>Cancel</button></div>
        </form>)}

      {tab === "orders" && <>
        <div className="flex flex-wrap gap-2"><a className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white" href={`${base}/orders?format=csv`}><Download className="h-4 w-4" aria-hidden /> Pick list (CSV)</a></div>
        {totals.length > 0 && <div className={card}><h2 className="mb-2 text-sm font-black uppercase text-slate-700">Totals to order or prepare</h2><ul className="text-sm font-semibold">{totals.map((t, i) => <li key={i}>{t.qty} x {t.product} ({t.option})</li>)}</ul></div>}
        {orders.map((o) => <div key={o.orderId} className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-black">{o.orderId} <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs uppercase">{o.status.replace("_", " ")}</span></h2><span className="text-sm font-black">{money(o.totalCents)}</span></div>
          <p className="text-sm font-semibold text-slate-600">{o.buyer.name}, {o.buyer.email}{o.buyer.phone ? `, ${o.buyer.phone}` : ""}{o.buyer.isMember ? " (member)" : ""}. {o.fulfilment === "ship" && o.address ? `Post to ${o.address.name}, ${o.address.line1}, ${o.address.suburb} ${o.address.state} ${o.address.postcode}.` : "Collect."} Pays {o.payMode === "online" ? "online" : "on pickup"}.</p>
          <ul className="text-sm font-semibold text-slate-700">{o.lines.map((l, i) => <li key={i}>{l.qty} x {l.productName} ({l.variantLabel}, {l.tierLabel}{l.dob ? `, born ${l.dob}` : ""}{l.earlyBirdPercent ? `, ${l.earlyBirdKind === "super" ? "super early bird" : "early bird"} ${l.earlyBirdPercent}% off` : l.salePercent ? `, ${l.salePercent}% off sale` : ""}{l.memberDiscountCents ? `, member discount -$${(l.memberDiscountCents / 100).toFixed(2)}` : ""})</li>)}</ul>
          {o.note && <p className="text-xs font-semibold text-slate-500">Note: {o.note}</p>}
          <div className="mt-2 flex flex-wrap gap-3 text-xs font-black uppercase">
            {o.status === "awaiting_payment" && (["cash", "bank transfer", "card"] as const).map((m) => <button key={m} className="underline" onClick={() => act(o.orderId, "paid", m)}>Paid ({m})</button>)}
            {(o.status === "awaiting_payment" || o.status === "paid") && <button className="underline" onClick={() => act(o.orderId, "fulfilled")}>{o.status === "awaiting_payment" ? "Collected and paid" : "Collected / checked in"}</button>}
            {o.status === "awaiting_payment" && <button className="text-red-700 underline" onClick={async () => { if ((await askConfirm("Cancel this order and return the stock?"))) void act(o.orderId, "cancelled"); }}>Cancel</button>}
            {(o.status === "paid" || o.status === "fulfilled") && <button className="text-red-700 underline" onClick={async () => { if ((await askConfirm("Refund this order in full? Card and PayPal payments go back to the buyer automatically. For cash, PayID or transfer you must pay them back yourself."))) void act(o.orderId, "refunded"); }}>Refund</button>}
          </div>
        </div>)}
        {orders.length === 0 && <p className="text-sm font-semibold text-slate-500">No orders yet.</p>}
      </>}

      {tab === "postage" && (
        <form onSubmit={savePostage} className={`${card} space-y-4`}>
          <p className="text-sm font-semibold text-slate-600">Postage is worked out from the weight of the order (set each product&apos;s weight when you edit it). Add a zone for each set of states, with a price for each weight band. A zone with no states covers everywhere else. With nothing set here, each product&apos;s flat postage fee is used.</p>
          {zones.map((z, zi) => { const setZ = (patch: Partial<typeof z>) => setZones(zones.map((x, j) => (j === zi ? { ...x, ...patch } : x))); return (
            <div key={zi} className="space-y-2 rounded-xl bg-slate-50 p-3">
              <div className="grid gap-2 sm:grid-cols-4"><div className="sm:col-span-2"><label className={labelCls}>Zone name</label><input className={inputCls} value={z.label} onChange={(e) => setZ({ label: e.target.value })} /></div><div><label className={labelCls}>States (e.g. QLD, NSW)</label><input className={inputCls} value={z.states} onChange={(e) => setZ({ states: e.target.value })} /></div><div><label className={labelCls}>Each extra kg above the top band ($)</label><input type="number" step="0.01" min="0" className={inputCls} value={z.perExtraKg} onChange={(e) => setZ({ perExtraKg: e.target.value })} /></div></div>
              {z.bands.map((b, bi) => <div key={bi} className="flex gap-2"><input aria-label="Up to (grams)" type="number" min="1" className={inputCls} placeholder="Up to (grams)" value={b.upToGrams} onChange={(e) => setZ({ bands: z.bands.map((x, j) => (j === bi ? { ...x, upToGrams: e.target.value } : x)) })} /><input aria-label="Price ($)" type="number" step="0.01" min="0" className={inputCls} placeholder="Price ($)" value={b.price} onChange={(e) => setZ({ bands: z.bands.map((x, j) => (j === bi ? { ...x, price: e.target.value } : x)) })} />{z.bands.length > 1 && <button type="button" className="text-xs font-black uppercase text-red-700 underline" onClick={() => setZ({ bands: z.bands.filter((_, j) => j !== bi) })}>Remove</button>}</div>)}
              <div className="flex gap-4 text-xs font-black uppercase"><button type="button" className="text-teal-700 underline" onClick={() => setZ({ bands: [...z.bands, { upToGrams: "", price: "" }] })}>Add a weight band</button><button type="button" className="text-red-700 underline" onClick={() => setZones(zones.filter((_, j) => j !== zi))}>Remove zone</button></div>
            </div>); })}
          <button type="button" className="text-xs font-black uppercase text-teal-700 underline" onClick={() => setZones([...zones, { label: "", states: "", perExtraKg: "", bands: [{ upToGrams: "500", price: "" }] }])}>Add a zone</button>
          <fieldset className="space-y-2 rounded-xl border-2 border-slate-100 p-3"><legend className="px-1 text-sm font-black uppercase text-slate-700">Australia Post live prices</legend>
            {!ausPost.available && <p className="text-xs font-semibold text-slate-500">Not switched on for this platform yet. Ask your administrator to add an Australia Post API key (AUSPOST_API_KEY). Until then the zone table above is used.</p>}
            <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={ausPost.on} disabled={!ausPost.available} onChange={(e) => setAusPost({ ...ausPost, on: e.target.checked })} /> Use Australia Post prices, with the zone table as a backup</label>
            {ausPost.on && <div className="grid gap-2 sm:grid-cols-4">{([["fromPostcode", "Post from (postcode)"], ["lengthCm", "Parcel length (cm)"], ["widthCm", "Parcel width (cm)"], ["heightCm", "Parcel height (cm)"]] as const).map(([k, l]) => <div key={k}><label className={labelCls} htmlFor={`ap-${k}`}>{l}</label><input id={`ap-${k}`} className={inputCls} value={ausPost[k]} onChange={(e) => setAusPost({ ...ausPost, [k]: e.target.value })} /></div>)}</div>}</fieldset>
          <button type="submit" disabled={busy} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Save postage</button>
        </form>)}

      {tab === "tickets" && <>
        <div className={`${card} space-y-3`}>
          <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">Door check-in ({door.counts.in} of {door.counts.total} in)</h2>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (scan.trim()) { void checkIn(scan.trim()); setScan(""); } }}>
            <input aria-label="Ticket code or scanned link" className={inputCls} placeholder="Scan or paste the ticket link or code" value={scan} onChange={(e) => setScan(e.target.value)} autoFocus />
            <button type="submit" className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white">Check in</button>
          </form>
          <p className="text-xs font-semibold text-slate-500">Use a phone camera or a USB/Bluetooth barcode scanner: the scanned link lands in the box above. Press Enter to check in.</p>
          {verdict && <p role="status" className={`rounded-xl px-3 py-2 text-sm font-black ${verdict.tone === "ok" ? "bg-emerald-50 text-emerald-900" : verdict.tone === "warn" ? "bg-amber-50 text-amber-900" : "bg-red-50 text-red-800"}`}>{verdict.text}</p>}
        </div>
        <div className={`${card} overflow-x-auto`}><table className="w-full text-sm"><thead><tr className="text-left text-xs font-black uppercase text-slate-500"><th scope="col">Holder</th><th scope="col">Event</th><th scope="col">Ticket</th><th scope="col">Status</th></tr></thead>
          <tbody>{door.tickets.map((t) => <tr key={t.ticketId} className="border-t border-slate-100"><td className="py-1.5 font-semibold">{t.holder}</td><td>{t.eventName}</td><td>{t.variantLabel} ({t.tierLabel})</td><td>{t.status.replace("_", " ")}</td></tr>)}
            {door.tickets.length === 0 && <tr><td colSpan={4} className="py-3 text-center font-semibold text-slate-500">No tickets yet.</td></tr>}</tbody></table></div>
      </>}
    </div>
  );
}

export default function ShopAdminPage() {
  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Finance" title="Shop and tickets" subtitle="Merchandise and event tickets, with sizes, stock, member and non-member prices, and orders." />
      <div className="mx-auto max-w-5xl px-4 py-6"><Suspense fallback={null}><Shop /></Suspense></div>
    </div>
  );
}
