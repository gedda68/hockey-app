"use client";
// Player draft, association side: rules, window, ranking, order and lottery, running the draft, trades, late arrivals, contracts.

import { askConfirm } from "@/lib/ui/dialogs";
import { use, useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";

import BackLink from "@/components/ui/BackLink";
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const inp = "rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";
const ghost = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide border-2 border-slate-300 text-slate-700 disabled:opacity-40";
const card = "rounded-2xl border-2 border-slate-200 bg-white p-4";

export default function DraftPage({ params }: { params: Promise<{ associationId: string }> }) {
  const { associationId } = use(params);
  const base = `/api/admin/associations/${associationId}/draft`;
  const [d, setD] = useState<Doc | null>(null);
  const [draftId, setDraftId] = useState("");
  const [proposed, setProposed] = useState<string[]>([]);
  const [form, setForm] = useState<Doc>({});
  const [create, setCreate] = useState({ season: String(new Date().getFullYear()), seasonEnd: "", nextSeasonStart: "" });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [scores, setScores] = useState<Record<string, { skill: string; history: string; other: string }>>({});
  const [pickMember, setPickMember] = useState("");
  const [addId, setAddId] = useState("");
  const [addTier, setAddTier] = useState(1);

  const load = useCallback(async (id?: string, ladder = false) => {
    const res = await fetch(`${base}?${id ? `draftId=${id}&` : ""}${ladder ? "ladder=1" : ""}`);
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(j.error ?? "Could not load"); return; }
    setD(j); setForm((f: Doc) => (Object.keys(f).length ? f : j.settings));
    if (j.draft) setDraftId(j.draft.draftId);
    if (j.proposedWorstFirst) setProposed(j.proposedWorstFirst);
  }, [base]);
  useEffect(() => { fetch(base).then((r) => r.json()).then((j) => { setD(j); setForm(j.settings ?? {}); if (j.draft) setDraftId(j.draft.draftId); }).catch(() => setErr("Could not load")); }, [base]);

  async function act(body: Doc, done: string) {
    setErr(""); setMsg("");
    const res = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(j.error ?? "Could not save"); return false; }
    setMsg(j.note ?? done); await load(body.draftId ?? draftId); return true;
  }

  if (!d) return <div className="p-8 text-sm font-semibold text-slate-500">{err || "Loading…"}</div>;
  const draft = d.draft as Doc | null;
  const clubName = (id: string) => d.clubs.find((c: Doc) => c.id === id)?.name ?? id;
  const pool = (d.entries as Doc[]).filter((e) => ["entered"].includes(e.status));
  const onClock = draft?.onTheClock as Doc | null;
  const move = (i: number, by: number) => setProposed((p) => { const n = [...p]; const j = i + by; if (j < 0 || j >= n.length) return n; [n[i], n[j]] = [n[j], n[i]]; return n; });

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Competitions" title="Player draft" subtitle="New players join the top divisions through the draft. Clubs pick in reverse ladder order with a weighted lottery for the bottom clubs." />
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <BackLink href={`/admin/associations/${associationId}`}>Back to the association</BackLink>
        {msg && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800">{msg}</p>}
        {err && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{err}</p>}

        <section className={card} aria-labelledby="rules">
          <h2 id="rules" className="text-lg font-black text-slate-900">Draft rules</h2>
          <label className="mt-2 flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={Boolean(form.enabled)} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> Run a player draft for this association</label>
          <p className="mt-1 text-xs font-semibold text-slate-500">Players under 15 are exempt. New players who don&apos;t nominate for a covered division skip the draft but can&apos;t play those divisions for three seasons. Switch this off and the draft stops applying: no new entries, and new players can be placed in any division. Existing drafts, entries and contracts are kept, and apply again if you switch it back on.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {([["tiersCovered", "Divisions covered (from the top)"], ["closesWeeksBeforeSeason", "Window closes (weeks before season)"], ["contractSeasons", "Contract (seasons played)"], ["rounds", "Rounds"], ["lotteryClubs", "Clubs in the lottery (from the bottom)"], ["lotteryPicks", "Picks decided by lottery"], ["maxPicksPerClub", "Most picks per club"], ["pickClockSeconds", "Pick clock (seconds)"], ["declineDays", "Days a player may decline"], ["startSeason", "Draft covers players first registered from (season)"]] as const).map(([k, label]) => (
              <label key={k} className="block text-xs font-black uppercase text-slate-500">{label}
                <input className={inp + " mt-1 w-full"} type="number" min={0} value={form[k] ?? ""} onChange={(e) => setForm({ ...form, [k]: Number(e.target.value) })} />
              </label>
            ))}
            <label className="block text-xs font-black uppercase text-slate-500 sm:col-span-3">Lottery weights, worst finish first (higher means better odds)
              <input className={inp + " mt-1 w-full"} value={(form.lotteryWeights ?? []).join(", ")} onChange={(e) => setForm({ ...form, lotteryWeights: e.target.value.split(",").map((x) => Number(x.trim())).filter((x) => x > 0) })} />
            </label>
          </div>
          <button className={btn + " mt-3"} onClick={() => act({ action: "settings", ...form }, "Draft rules saved")}>Save rules</button>
        </section>

        {d.settings.enabled && (
          <section className={card} aria-labelledby="new">
            <h2 id="new" className="text-lg font-black text-slate-900">Set up a draft</h2>
            <div className="mt-2 grid gap-3 sm:grid-cols-4">
              <label className="text-xs font-black uppercase text-slate-500">Season ending<input className={inp + " mt-1 w-full"} value={create.season} onChange={(e) => setCreate({ ...create, season: e.target.value })} /></label>
              <label className="text-xs font-black uppercase text-slate-500">Season ends<input type="date" className={inp + " mt-1 w-full"} value={create.seasonEnd} onChange={(e) => setCreate({ ...create, seasonEnd: e.target.value })} /></label>
              <label className="text-xs font-black uppercase text-slate-500">Next season starts<input type="date" className={inp + " mt-1 w-full"} value={create.nextSeasonStart} onChange={(e) => setCreate({ ...create, nextSeasonStart: e.target.value })} /></label>
              <button className={btn + " self-end"} onClick={() => act(({ action: "create", ...create }), "Draft created. The window opens the day after the season ends.")}>Create</button>
            </div>
            {(d.drafts as Doc[]).length > 0 && (
              <label className="mt-3 block text-xs font-black uppercase text-slate-500">Draft
                <select className={inp + " mt-1 w-full"} value={draftId} onChange={(e) => { setDraftId(e.target.value); load(e.target.value); }}>
                  {(d.drafts as Doc[]).map((x) => <option key={x.draftId} value={x.draftId}>{`${x.season} draft (${x.status})`}</option>)}
                </select>
              </label>
            )}
          </section>
        )}

        {draft && (
          <>
            <section className={card} aria-labelledby="status">
              <h2 id="status" className="text-lg font-black text-slate-900">{draft.season} draft: {draft.status}</h2>
              <p className="text-sm font-semibold text-slate-600">Window {draft.window.opens} to {draft.window.closes} ({draft.windowState}). The draft is held on {draft.window.draftDate}.</p>
              {draft.lottery && <p className="mt-1 text-sm font-semibold text-slate-600">Lottery drawn from {draft.lottery.clubs.map(clubName).join(", ")}; first picks went to {draft.lottery.drawn.map(clubName).join(" then ")}. Seed {draft.lottery.seed} is kept so the draw can be checked.</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button className={ghost} disabled={draft.status === "live" || draft.status === "complete"} onClick={() => load(draftId, true)}>Propose order from last season&apos;s ladder</button>
                <button className={btn} disabled={draft.status === "live" || draft.status === "complete"} onClick={() => act({ action: "order", draftId, ...(proposed.length ? { worstFirst: proposed } : {}) }, "Order drawn")}>Draw the order</button>
                <button className={btn} disabled={draft.status !== "ordered"} onClick={() => act({ action: "start", draftId }, "Draft started")}>Start the draft</button>
                <button className={ghost} disabled={draft.status !== "live"} onClick={() => act({ action: "complete", draftId }, "Draft completed")}>Finish early</button>
              </div>
              {proposed.length > 0 && draft.status !== "live" && draft.status !== "complete" && (
                <div className="mt-3">
                  <p className="text-xs font-black uppercase text-slate-500">Worst finish first (move clubs to adjust before the draw)</p>
                  <ol className="mt-1 space-y-1">
                    {proposed.map((c, i) => (
                      <li key={c} className="flex items-center gap-2 text-sm font-bold"><span className="w-6 text-slate-400">{i + 1}</span>{clubName(c)}
                        <button className={ghost} aria-label={`Move ${clubName(c)} up`} onClick={() => move(i, -1)}>↑</button>
                        <button className={ghost} aria-label={`Move ${clubName(c)} down`} onClick={() => move(i, 1)}>↓</button>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </section>

            <section className={card} aria-labelledby="pool">
              <h2 id="pool" className="text-lg font-black text-slate-900">Pool and ranking</h2>
              <p className="text-xs font-semibold text-slate-500">Each player is ranked 1 to N among those nominating for the same division. At least two panel members score each player out of 10. Anyone linked to the player&apos;s last club, or related to them, is left out of the score.</p>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead><tr className="text-xs font-black uppercase text-slate-500"><th className="py-1">Rank</th><th>Division</th><th>Player</th><th>Score</th><th>Status</th><th>Your score (skill, history, other)</th></tr></thead>
                  <tbody>
                    {(d.entries as Doc[]).map((e) => {
                      const sc = scores[e.entryId] ?? { skill: "", history: "", other: "" };
                      return (
                        <tr key={e.entryId} className="border-t border-slate-100 align-top">
                          <td className="py-1 font-black">{e.rank ?? "–"}</td>
                          <td>{e.tier ?? 1}</td>
                          <td className="font-bold">{e.name}{e.late ? <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-black uppercase text-amber-800">late</span> : null}{e.source === "release" ? <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] font-black uppercase text-slate-600">released</span> : null}</td>
                          <td>{e.score ?? `${e.scorers}/2 scorers`}</td>
                          <td>{e.status}{e.clubName ? ` · ${e.clubName}` : ""}
                            {e.exemption?.status === "requested" && (
                              <div className="mt-1 rounded-lg bg-amber-50 p-2 text-xs"><b>Hardship:</b> {e.exemption.reason}
                                <div className="mt-1 flex gap-1"><button className={btn} onClick={() => act({ action: "exempt", entryId: e.entryId, decision: "approved" }, "Exemption approved")}>Approve (any club)</button><button className={ghost} onClick={() => act({ action: "exempt", entryId: e.entryId, decision: "rejected" }, "Exemption rejected")}>Reject</button></div>
                              </div>)}
                          </td>
                          <td>
                            {e.status === "entered" && draft.status !== "complete" && (
                              <div className="flex items-center gap-1">
                                {(["skill", "history", "other"] as const).map((k) => <input key={k} aria-label={`${e.name} ${k}`} className={inp + " w-14 px-2 py-1"} type="number" min={0} max={10} step={0.5} value={sc[k]} onChange={(ev) => setScores({ ...scores, [e.entryId]: { ...sc, [k]: ev.target.value } })} />)}
                                <button className={btn} onClick={() => act({ action: "score", draftId, entryId: e.entryId, ...sc }, "Score saved")}>Save</button>
                              </div>)}
                            {e.late && e.status === "entered" && <button className={ghost + " mt-1"} onClick={() => act({ action: "offer", draftId, entryId: e.entryId }, "Offered to the next club in turn")}>Offer to next club</button>}
                            {e.offer?.clubId && <div className="text-xs font-semibold text-slate-500">Offered to {clubName(e.offer.clubId)}</div>}
                          </td>
                        </tr>);
                    })}
                  </tbody>
                </table>
                {!(d.entries as Doc[]).length && <p className="py-2 text-sm font-semibold text-slate-500">Nobody has entered yet.</p>}
              </div>
              <div className="mt-3 flex gap-2"><input className={inp} placeholder="Member ID to enter on their behalf" value={addId} onChange={(e) => setAddId(e.target.value)} /><select className={inp} aria-label="Division nominated" value={addTier} onChange={(e) => setAddTier(Number(e.target.value))}>{Array.from({ length: d.settings.tiersCovered }, (_, i) => <option key={i + 1} value={i + 1}>{`Division ${i + 1}`}</option>)}</select><button className={ghost} onClick={() => act({ action: "add", draftId, memberId: addId, tier: addTier }, "Player entered").then((ok) => ok && setAddId(""))}>Enter player</button></div>
            </section>

            {(draft.picks as Doc[]).length > 0 && (
              <section className={card} aria-labelledby="picks">
                <h2 id="picks" className="text-lg font-black text-slate-900">Picks</h2>
                {draft.status === "live" && onClock && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-indigo-50 p-3">
                    <b>Pick {onClock.pickNo}: {clubName(onClock.ownerClubId)} is on the clock</b>
                    <select className={inp} aria-label="Player to pick" value={pickMember} onChange={(e) => setPickMember(e.target.value)}><option value="">Choose a player…</option>{pool.map((p) => <option key={p.memberId} value={p.memberId}>{`${p.rank ?? "–"}. ${p.name}`}</option>)}</select>
                    <button className={btn} disabled={!pickMember} onClick={() => act({ action: "pick", draftId, pickNo: onClock.pickNo, memberId: pickMember }, "Pick made").then(() => setPickMember(""))}>Make pick</button>
                    <button className={ghost} onClick={() => act({ action: "pass", draftId, pickNo: onClock.pickNo }, "Passed. The pick comes back at the end.")}>Pass</button>
                  </div>)}
                <ol className="mt-2 space-y-1 text-sm">
                  {(draft.picks as Doc[]).map((p) => <li key={p.pickNo} className="flex gap-2"><span className="w-8 font-black text-slate-400">{p.pickNo}</span><span className="font-bold">{clubName(p.ownerClubId)}</span>{p.ownerClubId !== p.originalClubId && <span className="text-xs text-slate-500">(from {clubName(p.originalClubId)})</span>}<span className="text-slate-600">{p.memberId ? (d.entries as Doc[]).find((e) => e.memberId === p.memberId)?.name : p.passed ? "passed" : ""}</span></li>)}
                </ol>
              </section>)}

            {(d.trades as Doc[]).length > 0 && (
              <section className={card} aria-labelledby="trades">
                <h2 id="trades" className="text-lg font-black text-slate-900">Pick trades</h2>
                <ul className="mt-2 space-y-2 text-sm">
                  {(d.trades as Doc[]).map((t) => (
                    <li key={t.tradeId} className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">{clubName(t.fromClubId)} gives pick {t.fromGives.join(", ") || "none"} · {clubName(t.toClubId)} gives pick {t.toGives.join(", ") || "none"}</span>
                      <span className="rounded bg-slate-100 px-2 text-xs font-black uppercase">{t.status}</span>
                      {t.status === "accepted" && <><button className={btn} onClick={() => act({ action: "trade", tradeId: t.tradeId, decision: "approved" }, "Trade approved")}>Approve</button><button className={ghost} onClick={() => act({ action: "trade", tradeId: t.tradeId, decision: "rejected" }, "Trade rejected")}>Reject</button></>}
                    </li>))}
                </ul>
              </section>)}
          </>
        )}

        {(d.contracts as Doc[]).length > 0 && (
          <section className={card} aria-labelledby="contracts">
            <h2 id="contracts" className="text-lg font-black text-slate-900">Active contracts</h2>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {(d.contracts as Doc[]).map((c) => (
                <li key={c.contractId} className="flex flex-wrap items-center gap-2 py-1.5">
                  <span className="font-bold">{c.name}</span><span className="text-slate-600">{c.clubName} · {c.seasonsPlayed.length} of {c.seasonsRequired} seasons played</span>
                  <button className={ghost} onClick={async () => (await askConfirm("Release this player? They go back into the next draft.")) && act({ action: "release", contractId: c.contractId }, "Released. They'll be in the next draft.")}>Release</button>
                </li>))}
            </ul>
          </section>)}
      </div>
    </div>
  );
}
