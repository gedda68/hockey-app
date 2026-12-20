"use client";
// Privacy reviewers: confirm new safety protections and decide requests to switch them off.
import { useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";

interface Person { memberId: string; name: string }
interface Ord { orderId: string; protectedName?: string; restrainedName?: string; reference: string; status: string; from?: string; to?: string }
interface Item { memberId: string; name: string; clubId?: string; status: string; since: string; reason?: string; offRequest?: { note: string; at: string } }
const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800";
const btn = "rounded-xl bg-[var(--brand-frame,#06054e)] px-3 py-1.5 text-xs font-black uppercase text-white";

export default function MemberProtectionReview() {
  const [items, setItems] = useState<Item[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [note, setNote] = useState<Record<string, string>>({});
  const [err, setErr] = useState(""); const [tick, setTick] = useState(0);
  const [orders, setOrders] = useState<Ord[]>([]);
  const [who, setWho] = useState<{ prot?: Person; other?: Person }>({});
  const [q, setQ] = useState<{ prot: string; other: string }>({ prot: "", other: "" });
  const [found, setFound] = useState<{ prot: Person[]; other: Person[] }>({ prot: [], other: [] });
  const [of, setOf] = useState({ reference: "", from: "", to: "", note: "" });
  const [info, setInfo] = useState("");
  useEffect(() => { fetch("/api/admin/member-protection").then((r) => r.json()).then((d) => { setItems(d.items ?? []); setOrders(d.orders ?? []); setLoaded(true); }).catch(() => setLoaded(true)); }, [tick]);
  async function act(i: Item, action: string) {
    setErr("");
    const res = await fetch("/api/admin/member-protection", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memberId: i.memberId, action, note: note[i.memberId] ?? "" }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(d.error ?? "Could not save"); return; }
    setTick((t) => t + 1);
  }
  async function search(k: "prot" | "other") {
    const d = await fetch(`/api/admin/integrity-cases?people=${encodeURIComponent(q[k])}`).then((r) => r.json()).catch(() => ({}));
    setFound((f) => ({ ...f, [k]: d.people ?? [] }));
  }
  async function record() {
    setErr(""); setInfo("");
    const res = await fetch("/api/admin/member-protection", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "record_order", memberId: who.prot?.memberId, restrainedMemberId: who.other?.memberId, ...of }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(d.error ?? "Could not save"); return; }
    setInfo(d.existingPlacements?.length ? `Recorded. ${d.existingPlacements.length} existing team placement(s) already have both people together and need sorting out: ${d.existingPlacements.map((p: { team: string; season: string }) => `${p.team} ${p.season}`).join(", ")}.` : "Recorded. They can't now be placed in the same team, squad or fixture.");
    setWho({}); setOf({ reference: "", from: "", to: "", note: "" }); setTick((t) => t + 1);
  }
  async function lift(o: Ord) {
    setErr("");
    const res = await fetch("/api/admin/member-protection", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lift_order", orderId: o.orderId, note: note[o.orderId] ?? "" }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(d.error ?? "Could not save"); return; }
    setTick((t) => t + 1);
  }
  const picker = (k: "prot" | "other", label: string) => (
    <div className="space-y-1">
      <p className="text-xs font-black uppercase text-slate-500">{label}: {who[k]?.name ?? "not chosen"}</p>
      <div className="flex gap-2"><input aria-label={`Search ${label}`} className={input} value={q[k]} onChange={(e) => setQ((x) => ({ ...x, [k]: e.target.value }))} placeholder="Search by name" /><button className={btn} onClick={() => void search(k)}>Search</button></div>
      {found[k].map((p) => <button key={p.memberId} className="mr-2 rounded-lg border px-2 py-1 text-xs font-bold" onClick={() => setWho((w) => ({ ...w, [k]: p }))}>{p.name}</button>)}
    </div>
  );
  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Governance" title="Safety protections" subtitle="Confirm new protections and decide requests to switch them off. Keep the reasons confidential." />
      <div className="mx-auto max-w-3xl space-y-3 px-4 py-6">
        {err && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{err}</p>}
        {!loaded ? <p role="status" className="text-sm font-semibold text-slate-500">Loading…</p> : items.length === 0 && <p className="text-sm font-semibold text-slate-500">Nothing waiting.</p>}
        {items.map((i) => (
          <div key={i.memberId} className="space-y-2 rounded-2xl bg-white p-4 shadow">
            <p className="font-black text-slate-900">{i.name} <span className="text-xs font-semibold text-slate-500">{i.clubId} · since {new Date(i.since).toLocaleDateString("en-AU")}</span></p>
            <p className="text-sm font-semibold text-slate-700">Reason given: {i.reason}</p>
            {i.status === "off_requested" ? (
              <>
                <p className="text-sm font-bold text-amber-800">Asks to switch off: {i.offRequest?.note}</p>
                <input aria-label="Your reason" className={input} placeholder="Record how you checked this is the member's own request" value={note[i.memberId] ?? ""} onChange={(e) => setNote((n) => ({ ...n, [i.memberId]: e.target.value }))} />
                <div className="flex gap-2"><button className={btn} onClick={() => act(i, "approve_off")}>Switch off</button><button className={btn} onClick={() => act(i, "decline_off")}>Keep protected</button></div>
              </>
            ) : <button className={btn} onClick={() => act(i, "confirm")}>Confirm protection</button>}
          </div>
        ))}

        <div className="space-y-3 rounded-2xl bg-white p-4 shadow">
          <h2 className="text-lg font-black text-slate-900">Court orders and restrictions</h2>
          <p className="text-sm font-semibold text-slate-600">Name the protected member and the person they must be kept apart from. Neither can then be placed in the same team, squad or match. Anyone trying to is only told the placement can&apos;t be made; they never learn why. Only protected members can have an order.</p>
          {info && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800">{info}</p>}
          {picker("prot", "Protected member")}
          {picker("other", "Must be kept apart from")}
          <input aria-label="Order reference" className={input} placeholder="Order reference (court, number, date)" value={of.reference} onChange={(e) => setOf({ ...of, reference: e.target.value })} />
          <div className="flex gap-2"><input aria-label="From" type="date" className={input} value={of.from} onChange={(e) => setOf({ ...of, from: e.target.value })} /><input aria-label="Until" type="date" className={input} value={of.to} onChange={(e) => setOf({ ...of, to: e.target.value })} /></div>
          <button className={btn} disabled={!who.prot || !who.other} onClick={() => void record()}>Record order</button>
          {orders.map((o) => (
            <div key={o.orderId} className="rounded-xl border border-slate-200 p-3 text-sm">
              <p className="font-black text-slate-900">{o.protectedName} kept apart from {o.restrainedName} <span className="font-semibold text-slate-500">{o.reference} · {o.status}{o.to ? ` · until ${o.to}` : ""}</span></p>
              {o.status === "active" && (<div className="mt-1 flex gap-2"><input aria-label="Why lift" className={input} placeholder="Why it is being lifted (a different reviewer from the one who recorded it)" value={note[o.orderId] ?? ""} onChange={(e) => setNote((n) => ({ ...n, [o.orderId]: e.target.value }))} /><button className={btn} onClick={() => void lift(o)}>Lift</button></div>)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
