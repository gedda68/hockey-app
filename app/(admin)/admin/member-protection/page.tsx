"use client";
// Privacy reviewers: confirm new safety protections and decide requests to switch them off.
import { useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";

interface Item { memberId: string; name: string; clubId?: string; status: string; since: string; reason?: string; offRequest?: { note: string; at: string } }
const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800";
const btn = "rounded-xl bg-[#06054e] px-3 py-1.5 text-xs font-black uppercase text-white";

export default function MemberProtectionReview() {
  const [items, setItems] = useState<Item[]>([]);
  const [note, setNote] = useState<Record<string, string>>({});
  const [err, setErr] = useState(""); const [tick, setTick] = useState(0);
  useEffect(() => { fetch("/api/admin/member-protection").then((r) => r.json()).then((d) => setItems(d.items ?? [])).catch(() => undefined); }, [tick]);
  async function act(i: Item, action: string) {
    setErr("");
    const res = await fetch("/api/admin/member-protection", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memberId: i.memberId, action, note: note[i.memberId] ?? "" }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(d.error ?? "Could not save"); return; }
    setTick((t) => t + 1);
  }
  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Governance" title="Safety protections" subtitle="Confirm new protections and decide requests to switch them off. Keep the reasons confidential." />
      <div className="mx-auto max-w-3xl space-y-3 px-4 py-6">
        {err && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{err}</p>}
        {items.length === 0 && <p className="text-sm font-semibold text-slate-500">Nothing waiting.</p>}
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
      </div>
    </div>
  );
}
