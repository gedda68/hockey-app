// Tournament fees (the same daily fee for every official, any role) and what each association owes for its officials.
"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

interface Payer { associationId: string; name: string; totalCents: number; paidCents: number; officials: number; funding: { mode: string } | null }
interface Data { tournament: boolean; fees: { dailyFeeCents: number; perDiemCentsPerDay: number }; payers: Payer[] }
const money = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function OfficialPayPanel({ seasonCompetitionId, canEdit = true }: { seasonCompetitionId: string; canEdit?: boolean }) {
  const url = `/api/admin/season-competitions/${encodeURIComponent(seasonCompetitionId)}/official-pay`;
  const [d, setD] = useState<Data | null>(null);
  const [daily, setDaily] = useState("0");
  const [perDiem, setPerDiem] = useState("0");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(url, { credentials: "include" }).catch(() => null);
    if (!r?.ok) return;
    const j = (await r.json()) as Data;
    setD(j); setDaily(String(j.fees.dailyFeeCents / 100)); setPerDiem(String(j.fees.perDiemCentsPerDay / 100));
  }, [url]);
  useEffect(() => { void load(); }, [load]);

  const send = async (method: string, body: unknown, ok: string) => {
    setBusy(true);
    try {
      const r = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Failed");
      toast.success(method === "POST" ? `${ok}: ${j.created} new, ${j.updated} refreshed${j.unpriced ? `, ${j.unpriced} without a rate` : ""}` : ok); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  };

  if (!d) return null;
  const inp = "w-24 rounded-lg border-2 border-slate-200 px-2 py-1 text-xs";
  return (
    <section className="space-y-3 rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
      <h2 className="text-sm font-black text-slate-800">{d.tournament ? "Tournament official pay" : "Competition role pay"}</h2>
      {d.tournament ? (
        <>
          <p className="text-xs font-semibold text-slate-500">Every official at the tournament is paid the same daily fee whatever their role, plus per diem, travel and accommodation. Each official&apos;s own association pays and records it.</p>
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-600">
            <label>Daily fee $ <input type="number" min={0} step="0.01" disabled={!canEdit} value={daily} onChange={(e) => setDaily(e.target.value)} className={inp} /></label>
            <label>Per diem per day $ <input type="number" min={0} step="0.01" disabled={!canEdit} value={perDiem} onChange={(e) => setPerDiem(e.target.value)} className={inp} /></label>
            {canEdit && <button disabled={busy} onClick={() => void send("PUT", { dailyFeeCents: Math.round(Number(daily) * 100), perDiemCentsPerDay: Math.round(Number(perDiem) * 100) }, "Saved")} className="rounded-xl bg-teal-600 px-4 py-2 font-black text-white disabled:opacity-60">Save</button>}
          </div>
        </>
      ) : <p className="text-xs font-semibold text-slate-500">Competition-wide roles are paid the season fee set on the technical pay schedule, by the hosting association.</p>}
      {canEdit && <button disabled={busy} onClick={() => void send("POST", {}, "Pay lines")} className="rounded-xl border-2 border-teal-300 px-4 py-2 text-xs font-black text-teal-800 disabled:opacity-60">Create or refresh pay lines</button>}
      {d.payers.map((p) => (
        <p key={p.associationId} className="flex flex-wrap gap-3 rounded-xl bg-slate-50 p-3 text-xs font-semibold text-slate-700"><span className="min-w-40 flex-1 font-black">{p.name}</span><span>{p.officials} {p.officials === 1 ? "official" : "officials"}</span><span>{money(p.totalCents)} owed</span><span>{money(p.paidCents)} paid</span><span>{p.funding ? (p.funding.mode === "player_levy" ? "Player levy" : "Annual fees") : "Funding not chosen"}</span></p>
      ))}
    </section>
  );
}
