// components/privacy/ChildConsentPanel.tsx
// For a parent or guardian: what they have agreed to for each child, and the means to give or withdraw it.
// Shown only for children young enough that a guardian has to consent (15 in Australia; the strictest age elsewhere).

"use client";

import { useCallback, useEffect, useState } from "react";
import { PURPOSES, PURPOSE_LABEL, NECESSARY, needsGuardianConsent, type Purpose } from "@/lib/privacy/consent";

interface Child { memberId: string; name: string; dateOfBirth?: string | null; country?: string | null }
interface C { consentId: string; purposes: Purpose[]; grantedAt: string; relationship: string; withdrawnAt?: string; withdrawnPurposes?: Purpose[] }

const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide";
const day = (s?: string) => (s ? new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "");

function ChildBlock({ child }: { child: Child }) {
  const [active, setActive] = useState<Purpose[]>([]);
  const [history, setHistory] = useState<C[]>([]);
  const [pick, setPick] = useState<Set<Purpose>>(new Set(NECESSARY));
  const [relationship, setRelationship] = useState("parent");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const res = await fetch(`/api/member/guardian-consents?childId=${encodeURIComponent(child.memberId)}`);
    const d = await res.json().catch(() => ({}));
    if (res.ok) { setActive(d.active ?? []); setHistory(d.consents ?? []); } else setMsg(d.error ?? "Couldn't load");
  }, [child.memberId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function give() {
    setMsg("");
    const res = await fetch("/api/member/guardian-consents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ childId: child.memberId, purposes: [...pick], relationship }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(d.error ?? "Couldn't save"); return; }
    setMsg("Consent recorded."); load();
  }
  async function stop(c: C, purposes?: Purpose[]) {
    const res = await fetch("/api/member/guardian-consents", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ consentId: c.consentId, purposes }) });
    if (res.ok) { setMsg("Withdrawn. This applies from now on."); load(); } else setMsg("Couldn't withdraw");
  }
  const toggle = (p: Purpose) => { const n = new Set(pick); if (n.has(p)) n.delete(p); else n.add(p); setPick(n); };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="font-black text-slate-800">{child.name}</p>
      <p className="mb-2 text-xs font-semibold text-slate-500">Currently agreed: {active.length ? active.map((p) => PURPOSE_LABEL[p]).join("; ") : "nothing yet"}</p>
      <div className="space-y-1">
        {PURPOSES.map((p) => (
          <label key={p} className="flex items-start gap-2 text-sm font-semibold text-slate-700">
            <input type="checkbox" checked={pick.has(p)} onChange={() => toggle(p)} className="mt-1" /> <span>{PURPOSE_LABEL[p]}{NECESSARY.includes(p) ? " (needed to take part)" : ""}</span>
          </label>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select value={relationship} onChange={(e) => setRelationship(e.target.value)} className="rounded-xl border-2 border-slate-200 px-2 py-1 text-xs font-bold">
          <option value="parent">I am their parent</option><option value="guardian">I am their guardian</option><option value="carer">I am their carer</option>
        </select>
        <button className={`${btn} bg-[var(--brand-frame,#06054e)] text-white`} onClick={give} disabled={!pick.size}>Give consent</button>
      </div>
      {history.filter((c) => !c.withdrawnAt).map((c) => (
        <div key={c.consentId} className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2 text-xs font-semibold text-slate-600">
          <span>Given {day(c.grantedAt)}</span>
          {c.purposes.filter((p) => !c.withdrawnPurposes?.includes(p)).map((p) => (
            <button key={p} className={`${btn} bg-slate-100 text-slate-700`} onClick={() => stop(c, [p])}>Withdraw: {PURPOSE_LABEL[p].split(":")[0]}</button>
          ))}
          <button className={`${btn} bg-red-100 text-red-800`} onClick={() => stop(c)}>Withdraw all</button>
        </div>
      ))}
      {msg && <p className="mt-2 text-xs font-bold text-slate-700">{msg}</p>}
    </div>
  );
}

export default function ChildConsentPanel() {
  const [kids, setKids] = useState<Child[]>([]);
  useEffect(() => {
    let live = true;
    fetch("/api/member/my-children").then((r) => r.json()).then((d) => {
      if (!live) return;
      setKids(((d.children ?? []) as (Child & { age: number | null })[]).filter((k) => k.dateOfBirth ? needsGuardianConsent(k.dateOfBirth, k.country) : false));
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!kids.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-black text-slate-800">Consent for your children</h2>
      <p className="text-xs font-semibold text-slate-500">Children under the age of consent need a parent or guardian to agree to how their information is used. You can change this at any time.</p>
      {kids.map((k) => <ChildBlock key={k.memberId} child={k} />)}
    </section>
  );
}
