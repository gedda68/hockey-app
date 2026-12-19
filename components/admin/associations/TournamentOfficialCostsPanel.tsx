// What this association pays for its own officials at tournaments: edit the claims, approve, mark paid, and choose how the cost is covered.
"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

interface Line { payId: string; seasonCompetitionId: string; displayName: string; type: string; roleLabel?: string; days: number; dailyFeeCents: number; perDiemCents: number; travelCents: number; accommodationCents: number; otherCents: number; totalCents: number; status: string }
interface Comp { seasonCompetitionId: string; name: string; totalCents: number; funding: { mode: string; playerCount?: number | null } | null; suggestedLevyCents: number | null }

const money = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cell = "w-24 rounded-lg border-2 border-slate-200 px-2 py-1 text-xs";

export default function TournamentOfficialCostsPanel({ associationId }: { associationId: string }) {
  const url = `/api/admin/associations/${encodeURIComponent(associationId)}/tournament-official-costs`;
  const [lines, setLines] = useState<Line[] | null>(null);
  const [comps, setComps] = useState<Comp[]>([]);
  const [busy, setBusy] = useState(false);
  const [players, setPlayers] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const r = await fetch(url, { credentials: "include" }).catch(() => null);
    if (!r?.ok) { setLines([]); return; }
    const j = await r.json();
    setLines(j.lines ?? []); setComps(j.competitions ?? []);
  }, [url]);
  useEffect(() => { void load(); }, [load]);

  const call = async (method: string, body: unknown, ok: string) => {
    setBusy(true);
    try {
      const r = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Failed");
      toast.success(ok); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  };
  const edit = (l: Line, key: string, dollars: string) => {
    const n = Math.round(Number(dollars) * 100);
    if (!Number.isFinite(n) || n < 0) return;
    void call("PATCH", { payId: l.payId, [key]: key === "days" ? Number(dollars) : n }, "Saved");
  };

  if (!lines) return null;
  if (!lines.length) return <p className="rounded-2xl border-2 border-slate-100 bg-white p-5 text-sm font-semibold text-slate-500">Nothing to pay yet. Costs appear here once a tournament&apos;s pay lines have been created.</p>;
  return (
    <div className="space-y-6">
      {comps.map((c) => (
        <section key={c.seasonCompetitionId} className="space-y-3 rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-black text-slate-800">{c.name}</h2>
            <p className="text-sm font-black text-slate-800">{money(c.totalCents)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-600">
            <span>How this is covered:</span>
            <button disabled={busy} onClick={() => void call("PUT", { seasonCompetitionId: c.seasonCompetitionId, mode: "annual_fees" }, "Saved")} className={`rounded-lg border-2 px-3 py-1 ${c.funding?.mode === "annual_fees" ? "border-teal-300 bg-teal-50 text-teal-800" : "border-slate-200"}`}>Part of annual fees</button>
            <span className="flex items-center gap-1">
              <button disabled={busy || !Number(players[c.seasonCompetitionId] ?? c.funding?.playerCount)} onClick={() => void call("PUT", { seasonCompetitionId: c.seasonCompetitionId, mode: "player_levy", playerCount: Number(players[c.seasonCompetitionId] ?? c.funding?.playerCount) }, "Saved")} className={`rounded-lg border-2 px-3 py-1 ${c.funding?.mode === "player_levy" ? "border-teal-300 bg-teal-50 text-teal-800" : "border-slate-200"}`}>Levy on each representing player</button>
              <input aria-label="Number of representing players" type="number" min={1} placeholder="players" value={players[c.seasonCompetitionId] ?? (c.funding?.playerCount ?? "")} onChange={(e) => setPlayers({ ...players, [c.seasonCompetitionId]: e.target.value })} className={cell} />
            </span>
            {c.suggestedLevyCents != null && c.suggestedLevyCents > 0 && <span className="font-black text-teal-700">{money(c.suggestedLevyCents)} per player</span>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs font-semibold text-slate-700">
              <thead><tr className="text-left uppercase text-slate-400"><th className="p-1">Official</th><th className="p-1">Days</th><th className="p-1">Daily fee</th><th className="p-1">Per diem</th><th className="p-1">Travel</th><th className="p-1">Accommodation</th><th className="p-1">Other</th><th className="p-1">Total</th><th className="p-1"></th></tr></thead>
              <tbody>
                {lines.filter((l) => l.seasonCompetitionId === c.seasonCompetitionId).map((l) => {
                  const t = l.type === "tournament", locked = l.status === "paid";
                  return (
                    <tr key={l.payId} className="border-t border-slate-100">
                      <td className="p-1 font-black">{l.displayName}{l.roleLabel ? <span className="block font-semibold text-slate-400">{l.roleLabel}</span> : null}</td>
                      <td className="p-1">{t ? <input aria-label="Days" type="number" min={0} disabled={locked || busy} defaultValue={l.days} onBlur={(e) => Number(e.target.value) !== l.days && edit(l, "days", e.target.value)} className="w-16 rounded-lg border-2 border-slate-200 px-2 py-1 text-xs" /> : "-"}</td>
                      <td className="p-1">{t ? money(l.dailyFeeCents) : "-"}</td>
                      {(["perDiemCents", "travelCents", "accommodationCents", "otherCents"] as const).map((k) => (
                        <td key={k} className="p-1">{t ? <input aria-label={k} type="number" min={0} step="0.01" disabled={locked || busy} defaultValue={l[k] / 100} onBlur={(e) => Math.round(Number(e.target.value) * 100) !== l[k] && edit(l, k, e.target.value)} className={cell} /> : "-"}</td>
                      ))}
                      <td className="p-1 font-black">{money(l.totalCents)}</td>
                      <td className="p-1 whitespace-nowrap">
                        {l.status === "paid" ? <span className="font-black text-teal-700">Paid</span> : (
                          <>
                            {l.status === "pending" && <button disabled={busy} className="mr-2 font-black text-teal-700 underline" onClick={() => void call("PATCH", { payId: l.payId, action: "approve" }, "Approved")}>Approve</button>}
                            <button disabled={busy} className="font-black text-teal-700 underline" onClick={async () => { if ((await askConfirm(`Mark ${l.displayName} paid, ${money(l.totalCents)}? This records an expense in your books.`))) void call("PATCH", { payId: l.payId, action: "paid" }, "Marked paid and recorded"); }}>Mark paid</button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
