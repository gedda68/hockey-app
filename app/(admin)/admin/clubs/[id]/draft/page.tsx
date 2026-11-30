"use client";
// Player draft, club side: the ranked pool, your picks, trades with other clubs, late-arrival offers and your contracted players.

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/admin/PageHeader";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const inp = "rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[#06054e] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-[#06054e] text-white disabled:opacity-40";
const ghost = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide border-2 border-slate-300 text-slate-700 disabled:opacity-40";
const card = "rounded-2xl border-2 border-slate-200 bg-white p-4";

export default function ClubDraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const base = `/api/admin/clubs/${encodeURIComponent(id)}/draft`;
  const [d, setD] = useState<Doc | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [pickMember, setPickMember] = useState("");
  const [toClub, setToClub] = useState("");
  const [mine, setMine] = useState<number[]>([]);
  const [theirs, setTheirs] = useState<number[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(base);
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(j.error ?? "Could not load"); return; }
    setD(j);
  }, [base]);
  useEffect(() => { fetch(base).then((r) => r.json()).then((j) => setD(j)).catch(() => setErr("Could not load")); }, [base]);

  async function act(body: Doc, done: string) {
    setErr(""); setMsg("");
    const res = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(j.error ?? "Could not save"); return; }
    setMsg(j.next ?? done); load();
  }
  const toggle = (list: number[], set: (n: number[]) => void, n: number) => set(list.includes(n) ? list.filter((x) => x !== n) : [...list, n]);

  if (!d) return <div className="p-8 text-sm font-semibold text-slate-500">{err || "Loading…"}</div>;
  if (!d.enabled || !d.draft) return (
    <div className="min-h-screen bg-slate-50"><PageHeader eyebrow="Club" title="Player draft" subtitle="Your association isn't running a draft right now." /><div className="mx-auto max-w-3xl px-4 py-6"><Link href={`/admin/clubs/${id}`} className="text-xs font-black uppercase text-[#06054e] underline">Back to the club</Link></div></div>
  );

  const draft = d.draft as Doc;
  const clubName = (cid: string) => d.clubs.find((c: Doc) => c.id === cid)?.name ?? cid;
  const clock = draft.onTheClock as Doc | null;
  const myTurn = draft.status === "live" && clock?.ownerClubId === d.clubId;
  const pool = (d.pool as Doc[]).filter((p) => p.status === "entered" && !p.offeredToMe);
  const picks = draft.picks as Doc[];
  const myPicks = picks.filter((p) => p.ownerClubId === d.clubId && !p.memberId);
  const theirPicks = picks.filter((p) => p.ownerClubId === toClub && !p.memberId);
  const offers = (d.pool as Doc[]).filter((p) => p.offeredToMe);

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Club" title="Player draft" subtitle={`${draft.season} draft: ${draft.status}. Held on ${draft.window.draftDate}.`} />
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <Link href={`/admin/clubs/${id}`} className="text-xs font-black uppercase text-[#06054e] underline">Back to the club</Link>
        {msg && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800">{msg}</p>}
        {err && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{err}</p>}

        {myTurn && (
          <section className="rounded-2xl border-2 border-indigo-300 bg-indigo-50 p-4" aria-label="Your pick">
            <h2 className="text-lg font-black text-indigo-950">Pick {clock!.pickNo}: you&apos;re on the clock</h2>
            <div className="mt-2 flex flex-wrap gap-2">
              <select className={inp} aria-label="Player to pick" value={pickMember} onChange={(e) => setPickMember(e.target.value)}><option value="">Choose a player…</option>{pool.map((p) => <option key={p.memberId} value={p.memberId}>{`Div ${p.tier} #${p.rank ?? "–"} ${p.name}`}</option>)}</select>
              <button className={btn} disabled={!pickMember} onClick={() => act({ action: "pick", pickNo: clock!.pickNo, memberId: pickMember }, "Pick made").then(() => setPickMember(""))}>Make pick</button>
              <button className={ghost} onClick={() => act({ action: "pass", pickNo: clock!.pickNo }, "Passed. Your pick comes back at the end of the round.")}>Pass</button>
            </div>
          </section>)}

        {offers.length > 0 && (
          <section className={card} aria-labelledby="offers">
            <h2 id="offers" className="text-lg font-black text-slate-900">Late arrivals offered to you</h2>
            <ul className="mt-2 space-y-1 text-sm">{offers.map((p) => <li key={p.entryId} className="flex flex-wrap items-center gap-2"><b>{p.name}</b>{p.rank ? `ranked ${p.rank}` : "not yet ranked"}<button className={btn} onClick={() => act({ action: "offer", entryId: p.entryId, decision: "accept" }, "Player signed")}>Take</button><button className={ghost} onClick={() => act({ action: "offer", entryId: p.entryId, decision: "pass" }, "Passed. The next club is offered the player.")}>Pass</button></li>)}</ul>
          </section>)}

        <section className={card} aria-labelledby="pool">
          <h2 id="pool" className="text-lg font-black text-slate-900">Ranked pool</h2>
          <p className="text-xs font-semibold text-slate-500">Ranked 1 to N among the players nominating for each division.</p>
          <ol className="mt-2 space-y-1 text-sm">
            {pool.map((p) => <li key={p.entryId} className="flex gap-2"><span className="w-14 font-black text-slate-400">D{p.tier} #{p.rank ?? "–"}</span><span className="font-bold">{p.name}</span>{p.minor && <span className="text-xs font-semibold text-slate-500">junior</span>}{p.late && <span className="text-xs font-black uppercase text-amber-700">late</span>}{p.score !== null && <span className="text-slate-500">{p.score}</span>}</li>)}
            {!pool.length && <li className="font-semibold text-slate-500">Nobody waiting in the pool.</li>}
          </ol>
        </section>

        <section className={card} aria-labelledby="picks">
          <h2 id="picks" className="text-lg font-black text-slate-900">Pick order</h2>
          <ol className="mt-2 space-y-1 text-sm">
            {picks.map((p) => <li key={p.pickNo} className={`flex gap-2 ${p.ownerClubId === d.clubId ? "font-black text-indigo-900" : ""}`}><span className="w-8 text-slate-400">{p.pickNo}</span><span>{clubName(p.ownerClubId)}</span>{p.ownerClubId !== p.originalClubId && <span className="text-xs text-slate-500">(from {clubName(p.originalClubId)})</span>}<span className="text-slate-600">{p.memberName ?? (p.passed ? "passed" : "")}</span></li>)}
            {!picks.length && <li className="font-semibold text-slate-500">The order hasn&apos;t been drawn yet.</li>}
          </ol>
        </section>

        {draft.status !== "live" && draft.status !== "complete" && picks.length > 0 && (
          <section className={card} aria-labelledby="trade">
            <h2 id="trade" className="text-lg font-black text-slate-900">Trade picks</h2>
            <p className="text-xs font-semibold text-slate-500">Pick for pick only, no cash. Both clubs agree, then the association approves. Trades close when the draft starts.</p>
            <select className={inp + " mt-2 w-full"} aria-label="Trade with" value={toClub} onChange={(e) => { setToClub(e.target.value); setTheirs([]); }}><option value="">Trade with…</option>{(d.clubs as Doc[]).filter((c) => c.id !== d.clubId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <fieldset><legend className="text-xs font-black uppercase text-slate-500">You give</legend>{myPicks.map((p) => <label key={p.pickNo} className="mr-3 inline-flex items-center gap-1 text-sm font-bold"><input type="checkbox" checked={mine.includes(p.pickNo)} onChange={() => toggle(mine, setMine, p.pickNo)} />Pick {p.pickNo}</label>)}</fieldset>
              <fieldset><legend className="text-xs font-black uppercase text-slate-500">You get</legend>{theirPicks.map((p) => <label key={p.pickNo} className="mr-3 inline-flex items-center gap-1 text-sm font-bold"><input type="checkbox" checked={theirs.includes(p.pickNo)} onChange={() => toggle(theirs, setTheirs, p.pickNo)} />Pick {p.pickNo}</label>)}</fieldset>
            </div>
            <button className={btn + " mt-3"} disabled={!toClub || (!mine.length && !theirs.length)} onClick={() => act({ action: "propose", toClubId: toClub, fromGives: mine, toGives: theirs }, "Trade offered").then(() => { setMine([]); setTheirs([]); })}>Offer trade</button>
          </section>)}

        {(d.trades as Doc[]).length > 0 && (
          <section className={card} aria-labelledby="mytrades">
            <h2 id="mytrades" className="text-lg font-black text-slate-900">Your trades</h2>
            <ul className="mt-2 space-y-2 text-sm">
              {(d.trades as Doc[]).map((t) => (
                <li key={t.tradeId} className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{clubName(t.fromClubId)} gives {t.fromGives.join(", ") || "none"} · {clubName(t.toClubId)} gives {t.toGives.join(", ") || "none"}</span>
                  <span className="rounded bg-slate-100 px-2 text-xs font-black uppercase">{t.status === "accepted" ? "waiting for the association" : t.status}</span>
                  {t.status === "proposed" && t.toClubId === d.clubId && <><button className={btn} onClick={() => act({ action: "respond", tradeId: t.tradeId, decision: "accept" }, "Accepted")}>Accept</button><button className={ghost} onClick={() => act({ action: "respond", tradeId: t.tradeId, decision: "reject" }, "Rejected")}>Reject</button></>}
                  {["proposed", "accepted"].includes(t.status) && t.fromClubId === d.clubId && <button className={ghost} onClick={() => act({ action: "respond", tradeId: t.tradeId, decision: "cancel" }, "Withdrawn")}>Withdraw</button>}
                </li>))}
            </ul>
          </section>)}

        <section className={card} aria-labelledby="contracts">
          <h2 id="contracts" className="text-lg font-black text-slate-900">Contracted players</h2>
          <p className="text-xs font-semibold text-slate-500">A contract runs for {d.settings.contractSeasons} seasons actually played for the club. If you release a player they go back into the next draft.</p>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {(d.contracts as Doc[]).map((c) => (
              <li key={c.contractId} className="flex flex-wrap items-center gap-2 py-1.5"><span className="font-bold">{c.name}</span><span className="text-slate-600">{c.seasonsPlayed.length} of {c.seasonsRequired} seasons played</span>
                <button className={ghost} onClick={() => window.confirm("Release this player? They go back into the next draft.") && act({ action: "release", contractId: c.contractId }, "Released")}>Release</button></li>))}
            {!(d.contracts as Doc[]).length && <li className="py-1.5 font-semibold text-slate-500">No contracted players yet.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}
