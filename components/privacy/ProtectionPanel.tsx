"use client";
// Safety protection: hide your photo, date of birth and contact details from other members and the public.
// Switching on is immediate; switching off needs a reviewer.
import { useEffect, useState } from "react";

interface P { memberId: string; name: string; protected: boolean; status: string | null; reviewed: boolean; self: boolean }
const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800";
const btn = "rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2 text-xs font-black uppercase text-white disabled:opacity-40";

export default function ProtectionPanel() {
  const [people, setPeople] = useState<P[]>([]);
  const [note, setNote] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    fetch("/api/member/protection").then((r) => r.json()).then((d) => setPeople(d.people ?? [])).catch(() => undefined);
  }, [tick]);

  async function act(p: P, action: "enable" | "request_off") {
    setMsg(null);
    const res = await fetch("/api/member/protection", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, note: note[p.memberId] ?? "", childId: p.self ? undefined : p.memberId }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg({ ok: false, text: d.error ?? "Could not save" }); return; }
    setMsg({ ok: true, text: action === "enable" ? "Protection is on now. A reviewer will confirm it." : "Your request has gone to a reviewer. Protection stays on until they decide." });
    setNote((n) => ({ ...n, [p.memberId]: "" })); setTick((t) => t + 1);
  }

  if (people.length === 0) return null;
  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow" aria-labelledby="prot-h">
      <h2 id="prot-h" className="text-lg font-black text-slate-900">Safety protection</h2>
      <p className="text-sm font-semibold text-slate-600">If you have a court order, a safety concern or a similar reason, switch this on. Other members and the public won&apos;t see your photo, date of birth or contact details. Your club and association registrars still can, because they need them to register and insure you. It takes effect straight away. The reason you give is seen only by privacy reviewers.</p>
      {msg && <p role="status" className={`rounded-xl p-3 text-sm font-bold ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}
      {people.map((p) => (
        <div key={p.memberId} className="space-y-2 rounded-xl border border-slate-200 p-3">
          <p className="font-black text-slate-900">{p.self ? "You" : p.name}: {p.protected ? (p.status === "off_requested" ? "protected, switch-off requested" : p.reviewed ? "protected" : "protected, waiting for a reviewer to confirm") : "not protected"}</p>
          {(!p.protected || p.status === "active") && (
            <>
              <input aria-label={p.protected ? "Why switch off" : "Reason for protection"} className={input} placeholder={p.protected ? "Why you want it switched off" : "Reason (only reviewers see this)"} value={note[p.memberId] ?? ""} onChange={(e) => setNote((n) => ({ ...n, [p.memberId]: e.target.value }))} />
              <button className={btn} onClick={() => act(p, p.protected ? "request_off" : "enable")}>{p.protected ? "Ask to switch off" : "Switch protection on"}</button>
            </>
          )}
        </div>
      ))}
    </section>
  );
}
