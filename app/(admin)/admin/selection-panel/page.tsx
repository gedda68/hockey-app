// app/(admin)/admin/selection-panel/page.tsx
// Selection panel for a rep-team window: appoint the panel, score nominees, and (chair) finalise the squad.
// Conflicts, exemptions and eligibility are shown next to each nominee. Ratifying and publishing stay on the
// nomination windows screen and are done by someone other than the chair.

"use client";

import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";

interface Win { windowId: string; title: string; status: string; ageGroup?: string }
interface Nominee {
  nominationId: string; name: string; status: string; clubName?: string; myScore: number | null; myConflict: string[];
  eligible: boolean | null; blocks: { message: string }[]; warnings: { message: string }[];
  exemptions: { reasonLabel: string; from: string; to: string }[];
  scores: { panelMemberId: string; score?: number; conflicted: boolean }[];
  average?: number | null; scorers?: number; quorumMet?: boolean; squadOrder?: number; isShadow: boolean; isReserve: boolean;
}
interface PanelData {
  window: { windowId: string; title: string; status: string };
  panel: { members: { memberId: string; name?: string; role: string }[]; quorum: number } | null;
  seat: { memberId: string; role: string } | null; nominees: Nominee[]; settings?: { appealsEnabled: boolean; feedbackEnabled: boolean };
}

const input = "rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";

export default function SelectionPanelPage() {
  const [wins, setWins] = useState<Win[]>([]);
  const [windowId, setWindowId] = useState("");
  const [data, setData] = useState<PanelData | null>(null);
  const [error, setError] = useState("");
  const [memberIds, setMemberIds] = useState("");
  const [fb, setFb] = useState<Record<string, string>>({});
  const [chairId, setChairId] = useState("");
  const [quorum, setQuorum] = useState(2);
  const [pick, setPick] = useState<Record<string, { in: boolean; shadow: boolean; reserve: boolean }>>({});

  useEffect(() => {
    fetch("/api/admin/nomination-windows?category=rep-team").then((r) => r.json()).then((d) => setWins(d.windows ?? [])).catch(() => setError("Could not load windows"));
  }, []);

  const load = useCallback(async (id: string) => {
    if (!id) { setData(null); return; }
    const res = await fetch(`/api/admin/selection-panels/${id}`);
    const d = await res.json();
    if (!res.ok) { setError(d.error ?? "Failed to load"); setData(null); return; }
    setError(""); setData(d);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(windowId); }, [windowId, load]);

  async function call(url: string, method: string, body: unknown) {
    setError("");
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json();
    if (!res.ok) { setError(d.error ?? "Failed"); return false; }
    await load(windowId);
    return true;
  }

  const savePanel = () => {
    const ids = memberIds.split(/[\s,]+/).filter(Boolean);
    if (chairId && !ids.includes(chairId)) ids.push(chairId);
    return call(`/api/admin/selection-panels/${windowId}`, "PUT", { members: ids.map((m) => ({ memberId: m, role: m === chairId ? "chair" : "member" })), quorum });
  };
  const score = (nominationId: string, value: number) => call(`/api/admin/selection-panels/${windowId}/scores`, "POST", { nominationId, score: value });
  const declare = (nominationId: string) => call(`/api/admin/selection-panels/${windowId}/scores`, "POST", { nominationId, declareConflict: true });
  const finalise = () => {
    const squad = Object.entries(pick).filter(([, v]) => v.in).map(([nominationId, v], i) => ({ nominationId, order: i + 1, isShadow: v.shadow, isReserve: v.reserve }));
    return call(`/api/admin/selection-panels/${windowId}/squad`, "POST", { squad });
  };

  const setFlag = (id: string, key: "in" | "shadow" | "reserve", value: boolean) =>
    setPick((p) => ({ ...p, [id]: { ...(p[id] ?? { in: false, shadow: false, reserve: false }), [key]: value } }));

  const closed = data?.window.status === "closed";
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <PageHeader eyebrow="Selection" title="Selection panel" subtitle="Score nominees, declare conflicts, and let the chair finalise the squad." />
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}
      <select className={input} value={windowId} onChange={(e) => setWindowId(e.target.value)}>
        <option value="">Choose a rep-team window…</option>
        {wins.map((w) => <option key={w.windowId} value={w.windowId}>{w.title} ({w.status})</option>)}
      </select>

      {data && (
        <>
          <section className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-5">
            <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">Panel</h2>
            {data.panel ? (
              <p className="text-sm text-slate-700">{data.panel.members.map((m) => `${m.name ?? m.memberId}${m.role === "chair" ? " (chair)" : ""}`).join(", ")} · quorum {data.panel.quorum}</p>
            ) : <p className="text-sm text-slate-500">No panel yet.</p>}
            {!["finalised", "ratified", "published"].includes(data.window.status) && (
              <div className="grid gap-2 md:grid-cols-4">
                <input className={`${input} md:col-span-2`} placeholder="Member IDs, comma separated (3 or more)" value={memberIds} onChange={(e) => setMemberIds(e.target.value)} />
                <input className={input} placeholder="Chair's member ID" value={chairId} onChange={(e) => setChairId(e.target.value)} />
                <input className={input} type="number" min={2} value={quorum} onChange={(e) => setQuorum(Number(e.target.value))} aria-label="Quorum" />
                <button className={btn} onClick={savePanel}>Save panel</button>
              </div>
            )}
          </section>

          <section className="space-y-3">
            {data.nominees.map((n) => (
              <div key={n.nominationId} className="rounded-2xl border-2 border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-black text-slate-800">{n.name} <span className="font-semibold text-slate-500">{n.clubName}</span></p>
                  <span className="text-xs font-bold text-slate-500">{n.status}{n.average != null ? ` · avg ${n.average}` : ""}{n.scorers != null ? ` · ${n.scorers} scored` : ""}{n.squadOrder ? ` · squad #${n.squadOrder}${n.isShadow ? " shadow" : ""}${n.isReserve ? " reserve" : ""}` : ""}</span>
                </div>
                {n.blocks.map((b, i) => <p key={i} className="text-xs font-bold text-red-700">Not eligible: {b.message}</p>)}
                {n.warnings.map((b, i) => <p key={i} className="text-xs font-bold text-amber-700">{b.message}</p>)}
                {n.exemptions.map((e, i) => <p key={i} className="text-xs font-bold text-sky-700">Exempt ({e.reasonLabel}) {e.from.slice(0, 10)} to {e.to.slice(0, 10)}</p>)}
                {n.myConflict.length > 0 && <p className="text-xs font-bold text-red-700">You can&apos;t score this nominee: {n.myConflict.join(", ")}</p>}
                {closed && data.seat && n.myConflict.length === 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
                      <button key={v} onClick={() => score(n.nominationId, v)} className={`h-8 w-8 rounded-lg text-xs font-black ${n.myScore === v ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-slate-100 text-slate-700"}`}>{v}</button>
                    ))}
                    <button onClick={() => declare(n.nominationId)} className="ml-2 text-xs font-bold text-slate-500 underline">Declare a conflict</button>
                  </div>
                )}
                {closed && data.seat?.role === "chair" && (
                  <label className="mt-2 flex flex-wrap items-center gap-3 text-xs font-bold text-slate-600">
                    <input type="checkbox" checked={!!pick[n.nominationId]?.in} onChange={(e) => setFlag(n.nominationId, "in", e.target.checked)} /> In squad
                    <input type="checkbox" checked={!!pick[n.nominationId]?.reserve} onChange={(e) => setFlag(n.nominationId, "reserve", e.target.checked)} /> Reserve
                    <input type="checkbox" checked={!!pick[n.nominationId]?.shadow} onChange={(e) => setFlag(n.nominationId, "shadow", e.target.checked)} /> Shadow
                  </label>
                )}
              </div>
            ))}
            {data.seat?.role === "chair" && data.settings && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm font-bold text-slate-700">
                <p className="mb-2 font-black text-slate-800">Chair&apos;s options for this squad</p>
                <label className="flex items-center gap-2"><input type="checkbox" checked={data.settings.appealsEnabled} onChange={(e) => call(`/api/admin/selection-panels/${windowId}/settings`, "PATCH", { appealsEnabled: e.target.checked })} /> Players can appeal the decision (for 14 days after publication)</label>
                <label className="mt-1 flex items-center gap-2"><input type="checkbox" checked={data.settings.feedbackEnabled} onChange={(e) => call(`/api/admin/selection-panels/${windowId}/settings`, "PATCH", { feedbackEnabled: e.target.checked })} /> Players who weren&apos;t selected receive written feedback</label>
                <p className="mt-1 text-xs font-semibold text-slate-500">Switching appeals off stops new appeals; ones already lodged are still decided.</p>
              </div>
            )}
            {data.settings?.feedbackEnabled && data.seat && ["finalised", "ratified", "published"].includes(data.window.status) && data.nominees.filter((n) => !n.squadOrder).map((n) => (
              <div key={`fb-${n.nominationId}`} className="rounded-2xl bg-white p-4 shadow">
                <p className="text-sm font-black text-slate-800">Feedback for {n.name}</p>
                <textarea className={input + " mt-1 w-full"} rows={3} aria-label={`Feedback for ${n.name}`} placeholder="Constructive feedback the player will see once the squad is published (at least 20 characters)" value={fb[n.nominationId] ?? ""} onChange={(e) => setFb({ ...fb, [n.nominationId]: e.target.value })} />
                <button className={btn + " mt-1"} onClick={async () => { const res = await fetch("/api/admin/selection-feedback", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ windowId, nominationId: n.nominationId, text: fb[n.nominationId] }) }); const d = await res.json().catch(() => ({})); setError(res.ok ? "" : d.error ?? "Could not save"); }}>Save feedback</button>
              </div>
            ))}
            {closed && data.seat?.role === "chair" && <button className={btn} onClick={finalise}>Finalise squad</button>}
            {data.window.status === "finalised" && <p className="text-sm font-semibold text-slate-600">Finalised. Someone other than the chair now ratifies it on the nomination windows screen.</p>}
          </section>
        </>
      )}
    </div>
  );
}
