"use client";
// Player draft, player and parent side: enter the draft, see your rank and pick, decline, ask for a hardship exemption.

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";
const ghost = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide border-2 border-slate-300 text-slate-700 disabled:opacity-40";

export default function MyDraftPage() {
  const [people, setPeople] = useState<Doc[] | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [reason, setReason] = useState<Record<string, string>>({});
  const [tier, setTier] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    const res = await fetch("/api/member/draft");
    const j = await res.json().catch(() => ({}));
    if (res.ok) setPeople(j.people ?? []); else setErr(j.error ?? "Could not load");
  }, []);
  useEffect(() => { fetch("/api/member/draft").then((r) => r.json()).then((j) => setPeople(j.people ?? [])).catch(() => setErr("Could not load")); }, []);

  async function act(body: Doc, done: string) {
    setErr(""); setMsg("");
    const res = await fetch("/api/member/draft", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(j.error ?? "Could not save"); return; }
    setMsg(done); load();
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Me" title="Player draft" subtitle="New players join the top divisions through the association's draft. A club that drafts you holds your contract for three seasons you play." />
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        {msg && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800">{msg}</p>}
        {err && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{err}</p>}
        {people === null && <p className="text-sm font-semibold text-slate-500">Loading…</p>}
        {people?.length === 0 && <p className="rounded-2xl border-2 border-slate-200 bg-white p-4 text-sm font-semibold text-slate-600">Nothing to do here. Your association isn&apos;t running a draft for you right now.</p>}
        {people?.map((p) => (
          <section key={p.memberId} className="rounded-2xl border-2 border-slate-200 bg-white p-4" aria-label={p.name}>
            <h2 className="text-lg font-black text-slate-900">{p.name}{p.self ? " (you)" : ""}</h2>
            {p.contract && <p className="mt-1 text-sm font-semibold text-slate-700">Contracted to {p.contract.clubName}: {p.contract.seasonsPlayed} of {p.contract.seasonsRequired} seasons played. Time away doesn&apos;t count, and the contract holds if you come back.</p>}
            {p.draft && (
              <p className="mt-1 text-sm font-semibold text-slate-600">{p.draft.season} draft: window {p.draft.window.opens} to {p.draft.window.closes} ({p.draft.windowState}). Held on {p.draft.window.draftDate}.</p>)}
            {p.draft && !p.entry && !p.contract && (
              p.underFifteen ? <p className="mt-2 text-sm font-semibold text-slate-700">Players under 15 don&apos;t go through the draft.</p>
              : p.barredUntil ? <p className="mt-2 text-sm font-semibold text-slate-700">You joined in a lower division, so you can&apos;t play the top divisions until the {p.barredUntil} season.</p>
              : p.exemptClubs.length > 0 ? <p className="mt-2 text-sm font-semibold text-slate-700">A family member plays at {p.exemptClubs.join(" or ")}, so you can join that club without the draft.</p>
              : !p.mustDraft ? <p className="mt-2 text-sm font-semibold text-slate-700">You&apos;ve played here before, so you don&apos;t need to be drafted.</p>
              : p.draft.windowState === "before" ? <p className="mt-2 text-sm font-semibold text-slate-700">The window opens on {p.draft.window.opens}.</p>
              : <div className="mt-2"><p className="text-sm font-semibold text-slate-700">To play in the top two divisions you need to be in the draft. If you don&apos;t nominate and join a lower division, you can&apos;t play the top divisions for three seasons. {p.draft.windowState === "closed" ? "The window has closed, so you'll be offered to clubs one at a time." : ""}</p><label className="mt-2 block text-xs font-black uppercase text-slate-500" htmlFor={`t-${p.memberId}`}>Division you are nominating for</label>
                <select id={`t-${p.memberId}`} className="mt-1 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold" value={tier[p.memberId] ?? 1} onChange={(e) => setTier({ ...tier, [p.memberId]: Number(e.target.value) })}>{Array.from({ length: p.draft.tiersCovered ?? 2 }, (_, i) => <option key={i + 1} value={i + 1}>{i === 0 ? "Top division" : `Division ${i + 1}`}</option>)}</select>
                <button className={btn + " ml-2"} onClick={() => act({ action: "enter", memberId: p.memberId, tier: tier[p.memberId] ?? 1 }, "Entered the draft")}>Enter the draft</button></div>)}
            {p.entry && (
              <div className="mt-2 space-y-2 text-sm font-semibold text-slate-700">
                {p.entry.status === "entered" && <p>In the pool, ranked {p.entry.rank ?? "–"} among players nominating for {p.entry.tier === 1 ? "the top division" : `division ${p.entry.tier}`}{p.entry.late ? " (late arrival)" : ""}.</p>}
                {p.entry.status === "drafted" && <p>Drafted by <b>{p.entry.clubName}</b>.{p.entry.canDecline ? ` You can decline within ${p.draft.declineDays} days; you'd then sit out the top two divisions this season and go back into the next draft.` : ""}</p>}
                {p.entry.status === "declined" && <p>You declined your pick, so you sit out the top two divisions this season and go back into the next draft.</p>}
                {p.entry.status === "undrafted" && <p>You weren&apos;t picked this time. You can still play below the top two divisions, and enter the next draft.</p>}
                {p.entry.status === "exempt" && <p>Your exemption was approved.</p>}
                {p.entry.exemption?.status === "requested" && <p>Your hardship request is waiting for the association.</p>}
                {p.entry.status === "entered" && (
                  <div className="flex flex-wrap items-start gap-2">
                    <button className={ghost} onClick={() => act({ action: "withdraw", memberId: p.memberId }, "Withdrawn from the draft")}>Withdraw</button>
                    {!p.entry.exemption && (
                      <div className="flex w-full flex-col gap-1"><label className="text-xs font-black uppercase text-slate-500" htmlFor={`h-${p.memberId}`}>Moving for work, study or family? Ask for a hardship exemption</label>
                        <textarea id={`h-${p.memberId}`} className="rounded-xl border-2 border-slate-200 p-2 text-sm" rows={2} value={reason[p.memberId] ?? ""} onChange={(e) => setReason({ ...reason, [p.memberId]: e.target.value })} />
                        <button className={ghost + " self-start"} onClick={() => act({ action: "hardship", memberId: p.memberId, reason: reason[p.memberId] }, "Request sent to the association")}>Send request</button></div>)}
                  </div>)}
                {p.entry.canDecline && <button className={ghost} onClick={async () => (await askConfirm("Decline this pick? You'll sit out the top two divisions this season.")) && act({ action: "decline", memberId: p.memberId }, "Pick declined")}>Decline the pick</button>}
              </div>)}
          </section>))}
      </div>
    </div>
  );
}
