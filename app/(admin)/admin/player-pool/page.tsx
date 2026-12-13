// app/(admin)/admin/player-pool/page.tsx
// The association player pool. Players who are not in their association's representative team are offered by age group;
// an association at the same level asks for one for a tournament; the player's association releases (and may set a fee),
// the asking association accepts, and the player (or a parent) agrees. Each person only sees the buttons for their own step.

"use client";

import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import type { PoolList, PoolRow } from "@/lib/pool/overview";
import { GENDER_LABEL, MIN_NOTICE_DAYS, TIERS, TIER_LABEL, type PoolOffer } from "@/lib/pool/rules";

type Row = PoolOffer & { nameHidden?: boolean; you?: { owner: boolean; requester: boolean; player: boolean; offerer: boolean } };
interface Assoc { id: string; name: string; level: number }
interface Tournament { tournamentId: string; title: string; startDate: string }

const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";
const alt = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-slate-100 text-slate-700";
const LABEL: Record<string, string> = { pending_approval: "Waiting for the player's association to approve", in_pool: "In the pool", requested: "Asked for. Waiting for the player's association", awaiting_acceptance: "Released. Waiting for the asking association to accept", awaiting_consent: "Waiting for the player (or parent) to agree", awaiting_payment: "Waiting for the release fee to be paid", loaned: "Agreed. Can play", declined: "Declined", withdrawn: "Withdrawn", recalled: "Recalled by the player's association", cancelled: "Cancelled (injury, illness or exceptional circumstances)" };
const ACTIVE = ["pending_approval", "in_pool", "requested", "awaiting_acceptance", "awaiting_consent", "awaiting_payment", "loaned"];

export default function PlayerPoolPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [assocs, setAssocs] = useState<Assoc[]>([]);
  const [acting, setActing] = useState("");
  const [ageGroups, setAgeGroups] = useState<string[]>([]);
  const [pools, setPools] = useState<PoolList[]>([]);
  const [loaned, setLoaned] = useState<(Row & { windows: { windowId: string; title: string; status: string; open: boolean; nomination: { status: string; shadow: boolean } | null }[] })[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [f, setF] = useState<Record<string, string>>({ tier: "city" });

  const load = useCallback(async () => {
    const d = await fetch("/api/admin/player-pool").then((r) => r.json()).catch(() => ({}));
    setRows(d.offers ?? []);
  }, []);
  useEffect(() => {
    let live = true;
    fetch("/api/admin/player-pool").then((r) => r.json()).then((d) => { if (live) setRows(d.offers ?? []); }).catch(() => undefined);
    fetch("/api/admin/player-pool?view=associations").then((r) => r.json()).then((d) => { if (!live) return; setAssocs(d.associations ?? []); if (d.associations?.[0]) setActing(d.associations[0].id); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!acting) return;
    let live = true;
    fetch(`/api/admin/player-pool?view=ageGroups&associationId=${encodeURIComponent(acting)}`).then((r) => r.json()).then((d) => { if (live) setAgeGroups(d.ageGroups ?? []); }).catch(() => undefined);
    return () => { live = false; };
  }, [acting]);
  const loadAvailable = useCallback(async () => {
    if (!acting) return;
    const q = new URLSearchParams({ view: "pools", associationId: acting, ...(f.fTier ? { tier: f.fTier } : {}), ...(f.fAge ? { ageGroup: f.fAge } : {}), ...(f.fGender ? { gender: f.fGender } : {}) });
    const d = await fetch(`/api/admin/player-pool?${q}`).then((r) => r.json()).catch(() => ({}));
    setPools(d.pools ?? []);
  }, [acting, f.fTier, f.fAge, f.fGender]);
  useEffect(() => {
    if (!acting) return;
    let live = true;
    const q = new URLSearchParams({ view: "pools", associationId: acting, ...(f.fTier ? { tier: f.fTier } : {}), ...(f.fAge ? { ageGroup: f.fAge } : {}), ...(f.fGender ? { gender: f.fGender } : {}) });
    fetch(`/api/admin/player-pool?${q}`).then((r) => r.json()).then((d) => { if (live) setPools(d.pools ?? []); }).catch(() => undefined);
    return () => { live = false; };
  }, [acting, f.fTier, f.fAge, f.fGender]);

  const loadLoaned = useCallback(async () => {
    if (!acting) return;
    const d = await fetch(`/api/admin/player-pool?view=loaned&associationId=${encodeURIComponent(acting)}`).then((r) => r.json()).catch(() => ({}));
    setLoaned(d.loaned ?? []);
  }, [acting]);
  useEffect(() => {
    if (!acting) return;
    let live = true;
    fetch(`/api/admin/player-pool?view=loaned&associationId=${encodeURIComponent(acting)}`).then((r) => r.json()).then((d) => { if (live) setLoaned(d.loaned ?? []); }).catch(() => undefined);
    return () => { live = false; };
  }, [acting]);

  async function send(url: string, method: string, body: unknown, done: string) {
    setError(""); setInfo("");
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError(d.error ?? "Could not save"); return; }
    setInfo(done); load(); loadAvailable(); loadLoaned();
  }
  const act = (o: Row, action: string, extra: Record<string, unknown> = {}, done = "Saved.") => send(`/api/admin/player-pool/${o.poolId}`, "PATCH", { action, note: f[o.poolId], ...extra }, done);
  async function pickTournaments(o: { poolId: string; ageGroup: string; seasonYear: string; gender: string }) {
    setF((p) => ({ ...p, [`open${o.poolId}`]: "1" }));
    const d = await fetch(`/api/admin/player-pool?view=tournaments&ageGroup=${encodeURIComponent(o.ageGroup)}&season=${o.seasonYear}&gender=${o.gender}`).then((r) => r.json()).catch(() => ({}));
    setTournaments(d.tournaments ?? []);
  }

  const mine = rows.filter((o) => ACTIVE.includes(o.status));
  const past = rows.filter((o) => !ACTIVE.includes(o.status));
  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader title="Player pool" subtitle="Players not in their association's rep team, offered by age group to associations at the same level" />
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
        {info && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">{info}</p>}

        <section className="space-y-2 rounded-2xl bg-white p-4 shadow">
          <h2 className="font-black text-slate-800">Offer a player to the pool</h2>
          <p className="text-xs font-semibold text-slate-600">Their own association approves it first. City and state pools are for players not in the full squad. The national pool is only for players picked as a reserve or shadow player for their state.</p>
          <input className={input} aria-label="Player's member ID (leave blank for yourself)" placeholder="Player's member ID (leave blank for yourself)" value={f.memberId ?? ""} onChange={(e) => setF({ ...f, memberId: e.target.value })} />
          <div className="grid gap-2 sm:grid-cols-3">
            <select className={input} aria-label="Pool" value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value })}>{TIERS.map((t) => <option key={t} value={t}>{TIER_LABEL[t]} pool</option>)}</select>
            <select className={input} aria-label="Age group" value={f.ageGroup ?? ""} onChange={(e) => setF({ ...f, ageGroup: e.target.value })}><option value="">Age group…</option>{(ageGroups.length ? ageGroups : ["Under 14", "Under 16", "Under 18", "Under 21", "Opens", "Masters 35", "Masters 40", "Masters 45", "Masters 50", "Masters 54"]).map((g) => <option key={g} value={g}>{g}</option>)}</select>
            <input className={input} aria-label="Season" inputMode="numeric" placeholder={`Season (${new Date().getFullYear()})`} value={f.seasonYear ?? ""} onChange={(e) => setF({ ...f, seasonYear: e.target.value })} />
          </div>
          <button className={btn} onClick={() => send("/api/admin/player-pool", "POST", { memberId: f.memberId || undefined, tier: f.tier, ageGroup: f.ageGroup, seasonYear: f.seasonYear || undefined }, "Offered. Their association will approve it.")}>Offer to the pool</button>
        </section>

        {assocs.length > 0 && (
          <section className="space-y-2 rounded-2xl bg-white p-4 shadow">
            <h2 className="font-black text-slate-800">The pools at your level</h2>
            <p className="text-xs font-semibold text-slate-600">Men and women, and each age group and level, are separate pools. A player marked Available can be picked up by any association at the same level; Loaned or Asked for shows who has them. Only associations at the same level as the player&apos;s see the pool, and only first name and last initial until the player has been accepted. Everything must be agreed at least {MIN_NOTICE_DAYS} days before the tournament.</p>
            <div className="grid gap-2 sm:grid-cols-4">
              <select className={input} aria-label="Asking for" value={acting} onChange={(e) => setActing(e.target.value)}>{assocs.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
              <select className={input} aria-label="Pool" value={f.fTier ?? ""} onChange={(e) => setF({ ...f, fTier: e.target.value })}><option value="">All pools</option>{TIERS.map((t) => <option key={t} value={t}>{TIER_LABEL[t]}</option>)}</select>
              <select className={input} aria-label="Age group filter" value={f.fAge ?? ""} onChange={(e) => setF({ ...f, fAge: e.target.value })}><option value="">All age groups</option>{ageGroups.map((g) => <option key={g} value={g}>{g}</option>)}</select>
              <select className={input} aria-label="Gender" value={f.fGender ?? ""} onChange={(e) => setF({ ...f, fGender: e.target.value })}><option value="">Men and women</option><option value="male">{GENDER_LABEL.male}</option><option value="female">{GENDER_LABEL.female}</option></select>
            </div>
            {pools.length === 0 && <p className="text-sm font-semibold text-slate-500">Nobody is in a pool at your level right now.</p>}
            {pools.map((l) => (
              <div key={l.key} className="rounded-xl border-2 border-slate-100">
                <div className="flex flex-wrap items-baseline justify-between gap-2 bg-slate-50 px-3 py-2">
                  <h3 className="font-black text-[var(--brand-ink,#06054e)]">{l.title} <span className="text-xs font-bold uppercase text-slate-500">{l.seasonYear}</span></h3>
                  <p className="text-xs font-bold uppercase text-slate-600">{l.availableCount} available of {l.rows.length}</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[40rem] text-left text-sm">
                    <caption className="sr-only">{l.title} player pool</caption>
                    <thead><tr className="text-xs font-black uppercase text-slate-500"><th scope="col" className="px-3 py-2">Name</th><th scope="col" className="px-3 py-2">Club / association</th><th scope="col" className="px-3 py-2">Team</th><th scope="col" className="px-3 py-2">Position</th><th scope="col" className="px-3 py-2">Availability</th></tr></thead>
                    <tbody>
                      {l.rows.map((r: PoolRow) => (
                        <tr key={r.poolId} className="border-t border-slate-100 align-top">
                          <td className="px-3 py-2 font-black text-slate-900">{r.name}</td>
                          <td className="px-3 py-2 font-semibold text-slate-700">{r.clubName}<br /><span className="text-xs text-slate-500">{r.associationName}</span></td>
                          <td className="px-3 py-2 font-semibold text-slate-700">{r.teamName || "—"}</td>
                          <td className="px-3 py-2 font-semibold text-slate-700">{r.position || "—"}</td>
                          <td className="px-3 py-2">
                            {r.available ? (
                              <span className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-black uppercase text-emerald-800">Available</span>
                            ) : (
                              <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-black uppercase ${r.loanedTo?.confirmed ? "bg-indigo-100 text-indigo-800" : "bg-amber-100 text-amber-800"}`}>{r.loanedTo?.confirmed ? "Loaned" : "Asked for"}</span>
                            )}
                            {r.loanedTo && <p className="mt-1 text-xs font-semibold text-slate-600">{r.loanedTo.associationName}: {r.loanedTo.tournamentName}</p>}
                            {r.available && !r.own && (f[`open${r.poolId}`] ? (
                              <div className="mt-2 flex flex-wrap gap-2">
                                <select className={alt} aria-label="Tournament" value={f[`t${r.poolId}`] ?? ""} onChange={(e) => setF({ ...f, [`t${r.poolId}`]: e.target.value })}><option value="">Tournament…</option>{tournaments.map((t) => <option key={t.tournamentId} value={t.tournamentId}>{t.title} ({t.startDate})</option>)}</select>
                                <button className={btn} onClick={() => send(`/api/admin/player-pool/${r.poolId}`, "PATCH", { action: "request", associationId: acting, tournamentId: f[`t${r.poolId}`] }, "Asked for. Their association will answer.")}>Ask for this player</button>
                              </div>
                            ) : <button className={`${btn} mt-2`} onClick={() => pickTournaments({ poolId: r.poolId, ageGroup: l.ageGroup, seasonYear: l.seasonYear, gender: l.gender })}>Ask for…</button>)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </section>
        )}

        {loaned.length > 0 && (
          <section className="space-y-2 rounded-2xl bg-white p-4 shadow">
            <h2 className="font-black text-slate-800">Players on loan to your association</h2>
            <p className="text-xs font-semibold text-slate-600">These players have agreed to play for you. Nominate them in your rep-team window so selectors can consider them with your own players. They show as on loan, with where they come from, in the selection panel.</p>
            {loaned.map((o) => (
              <div key={o.poolId} className="rounded-xl border-2 border-slate-100 p-3">
                <p className="font-black text-slate-900">{o.memberName} <span className="font-semibold text-slate-500">{o.clubName} · on loan from {o.associationName}</span></p>
                <p className="text-xs font-bold uppercase text-slate-500">{o.gender ? `${GENDER_LABEL[o.gender]} · ` : ""}{o.ageGroup} · {o.request?.tournamentName}</p>
                {o.windows.length === 0 && <p className="mt-1 text-xs font-semibold text-slate-600">No {o.ageGroup} rep-team nomination window yet for this season. Open one in Nomination windows.</p>}
                {o.windows.map((w) => (
                  <div key={w.windowId} className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-700">
                    <span>{w.title}:</span>
                    {w.nomination ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-black uppercase text-emerald-800">Nominated ({w.nomination.status}{w.nomination.shadow ? ", reserve/shadow" : ""})</span>
                      : w.open ? <button className={btn} onClick={() => send("/api/admin/nominations/submit", "POST", { windowId: w.windowId, nomineeId: o.memberId, nomineeType: "member" }, "Nominated. They are asked to accept.")}>Nominate</button>
                      : <span className="text-xs text-slate-500">Window is {w.status}</span>}
                  </div>
                ))}
              </div>
            ))}
          </section>
        )}

        <h2 className="font-black text-slate-800">Offers and requests</h2>
        {mine.length === 0 && <p className="text-sm font-semibold text-slate-500">Nothing in progress.</p>}
        {mine.map((o) => (
          <div key={o.poolId} className="rounded-2xl bg-white p-4 shadow">
            <p className="font-black text-slate-900">{o.memberName} <span className="font-semibold text-slate-500">{o.clubName} · {o.associationName}</span><span className="ml-2 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-black uppercase text-indigo-700">{o.gender ? `${GENDER_LABEL[o.gender]} · ` : ""}{o.ageGroup} · {TIER_LABEL[o.tier]}</span></p>
            <p className="text-xs font-bold uppercase text-slate-500">{LABEL[o.status]}</p>
            {o.request && <p className="mt-1 text-xs font-bold text-slate-700">Asked for by {o.request.associationName} for {o.request.tournamentName} ({o.request.tournamentStart}). Must be agreed {MIN_NOTICE_DAYS}+ days before.</p>}
            {!!o.releaseFeeCents && <p className="mt-1 text-xs font-bold text-slate-700">Release fee: ${(o.releaseFeeCents / 100).toFixed(2)}, paid by the player to {o.associationName}.</p>}
            <div className="mt-2 space-y-2">
              <input className={input} aria-label="Note" placeholder="Note or reason (needed to decline or refuse)" value={f[o.poolId] ?? ""} onChange={(e) => setF({ ...f, [o.poolId]: e.target.value })} />
              <div className="flex flex-wrap gap-2">
                {o.status === "pending_approval" && o.you?.owner && <><button className={btn} onClick={() => act(o, "approve", {}, "Approved. They are in the pool.")}>Approve</button><button className={alt} onClick={() => act(o, "decline_offer")}>Decline</button></>}
                {o.status === "requested" && o.you?.owner && <>
                  <input type="number" min="0" step="0.01" className={alt} aria-label="Release fee in dollars (0 for none)" placeholder="Release fee $ (0 for none)" value={f[`fee${o.poolId}`] ?? ""} onChange={(e) => setF({ ...f, [`fee${o.poolId}`]: e.target.value })} />
                  <button className={btn} onClick={() => act(o, "release", { feeCents: Math.round(Number(f[`fee${o.poolId}`] || 0) * 100) }, "Released.")}>Release player</button>
                  <button className={alt} onClick={() => act(o, "refuse_release")}>Refuse</button></>}
                {o.status === "awaiting_acceptance" && o.you?.requester && <><button className={btn} onClick={() => act(o, "accept", {}, "Accepted. The player is asked to agree.")}>Accept player</button><button className={alt} onClick={() => act(o, "decline")}>Decline</button></>}
                {o.status === "awaiting_consent" && o.you?.player && <><button className={btn} onClick={() => act(o, "consent", {}, "Thank you.")}>I agree to play</button><button className={alt} onClick={() => act(o, "decline_consent")}>No thanks</button></>}
                {["requested", "awaiting_acceptance", "awaiting_consent"].includes(o.status) && o.you?.requester && <button className="text-xs font-black uppercase text-red-700" onClick={() => act(o, "withdraw_request", {}, "Request withdrawn.")}>Withdraw request</button>}
                {["awaiting_payment", "loaned"].includes(o.status) && o.you?.owner && <button className={alt} onClick={() => act(o, "recall", {}, "Recalled. The release fee goes back to the player.")}>Recall player ({MIN_NOTICE_DAYS}+ days before)</button>}
                {["awaiting_payment", "loaned"].includes(o.status) && (o.you?.owner || o.you?.player || o.you?.requester) && <button className="text-xs font-black uppercase text-red-700" onClick={() => act(o, "cancel_exceptional", {}, "Cancelled. Any release fee is refunded.")}>Cancel: injury, illness or exceptional circumstances</button>}
                {["pending_approval", "in_pool", "requested", "awaiting_acceptance", "awaiting_consent"].includes(o.status) && (o.you?.offerer || o.you?.player || o.you?.owner) && <button className="text-xs font-black uppercase text-red-700" onClick={() => act(o, "withdraw_offer", {}, "Out of the pool.")}>Take out of the pool</button>}
              </div>
            </div>
          </div>
        ))}
        {past.length > 0 && <details className="rounded-2xl bg-white p-4 shadow"><summary className="cursor-pointer text-sm font-black text-slate-700">Finished ({past.length})</summary>
          {past.map((o) => <p key={o.poolId} className="mt-2 text-sm font-semibold text-slate-600">{o.memberName} · {o.ageGroup} · {LABEL[o.status]}{o.request ? ` · ${o.request.associationName}, ${o.request.tournamentName}` : ""}</p>)}</details>}
      </div>
    </div>
  );
}
