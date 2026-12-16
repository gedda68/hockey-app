"use client";

// An umpire's own page for one match: where, when, who with, what they're paid, and whether the report is in.
import { use, useEffect, useState } from "react";
import Link from "next/link";
import type { MyMatchView } from "@/lib/officiating/myMatch";
import { STATE_LABEL } from "@/lib/officiating/matchReport";

const money = (c: number | null, cur: string) => (c == null ? "To be set" : new Intl.NumberFormat("en-AU", { style: "currency", currency: cur }).format(c / 100));
const PAY_WORD: Record<string, string> = { pending: "Not yet approved", approved: "Approved, awaiting payment", paid: "Paid" };

export default function MyMatchPage({ params }: { params: Promise<{ fixtureId: string }> }) {
  const { fixtureId } = use(params);
  const [m, setM] = useState<MyMatchView | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void (async () => {
      const r = await fetch(`/api/member/my-match?fixtureId=${encodeURIComponent(fixtureId)}`, { credentials: "include", cache: "no-store" }).catch(() => null);
      const d = await r?.json().catch(() => ({}));
      if (r?.ok) setM(d.match); else setError(r?.status === 401 ? "Sign in to see your match." : d?.error || "Couldn't load this match.");
    })();
  }, [fixtureId]);

  const download = () => {
    if (!m?.calendar) return;
    const url = URL.createObjectURL(new Blob([m.calendar], { type: "text/calendar" }));
    const a = document.createElement("a"); a.href = url; a.download = `umpire-${m.fixtureId.replace(/[^A-Za-z0-9_-]/g, "-")}.ics`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (error) return <div className="mx-auto max-w-2xl px-4 py-12"><p className="rounded-2xl bg-white p-6 text-center font-bold text-slate-600">{error}</p><Link href="/my-umpiring" className="mt-4 block text-center text-sm font-black underline">Back to My umpiring</Link></div>;
  if (!m) return <div className="mx-auto max-w-2xl px-4 py-12 text-center text-slate-600">Loading…</div>;

  const when = m.scheduledStart ? new Date(m.scheduledStart).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }) : "Time to be confirmed";
  const place = [m.venue, m.address].filter(Boolean).join(", ");
  const card = "rounded-2xl border border-slate-200 bg-white p-5";

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-10">
      <Link href="/my-umpiring" className="text-sm font-black text-[var(--brand-ink,#06054e)] underline">My umpiring</Link>
      <div className={card}>
        <p className="text-xs font-black uppercase text-slate-500">{m.competition}{m.round != null ? ` · Round ${m.round}` : ""}</p>
        <h1 className="mt-1 text-2xl font-black text-[var(--brand-ink,#06054e)]">{m.home} v {m.away}</h1>
        <p className="mt-2 font-bold text-slate-700">{when}</p>
        <p className="text-sm font-semibold text-slate-600">{m.venue || "Venue to be confirmed"}{m.pitch ? ` · ${m.pitch}` : ""}</p>
        {m.address && <p className="text-sm text-slate-500">{m.address}</p>}
        {/cancel|postpone/i.test(m.status) && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm font-black text-red-700">This match is {m.status.toLowerCase()}.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {place && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`} target="_blank" rel="noopener noreferrer" className="rounded-lg border-2 border-slate-200 px-3 py-1.5 text-xs font-black text-slate-700">Directions</a>}
          {m.calendar && <button type="button" onClick={download} className="rounded-lg border-2 border-slate-200 px-3 py-1.5 text-xs font-black text-slate-700">Add to calendar</button>}
        </div>
      </div>

      <div className={card}>
        <h2 className="font-black text-slate-900">Your appointment</h2>
        <p className="mt-1 text-sm font-semibold text-slate-700">{m.me.umpireType || "Umpire"}{m.me.standby ? " (standby)" : ""} · {m.me.allocationStatus}</p>
        {m.others.length > 0 && (
          <>
            <h3 className="mt-3 text-sm font-black text-slate-900">With you</h3>
            <ul className="text-sm text-slate-700">{m.others.map((o, i) => <li key={i}>{o.name} · {o.umpireType}{o.standby ? " (standby)" : ""}</li>)}</ul>
          </>
        )}
      </div>

      <div className={card}>
        <h2 className="font-black text-slate-900">Your pay for this match</h2>
        {m.pay.length === 0 ? <p className="mt-1 text-sm text-slate-600">Nothing recorded yet. It appears once the association sets the match fee.</p> : (
          <ul className="mt-1 text-sm font-semibold text-slate-700">{m.pay.map((p, i) => <li key={i}>{money(p.amountCents, p.currency)} · {PAY_WORD[p.status] ?? p.status}</li>)}</ul>
        )}
        <Link href="/my-pay" className="mt-2 inline-block text-xs font-black underline">All my pay</Link>
      </div>

      <div className={card}>
        <h2 className="font-black text-slate-900">Match report</h2>
        <p className="mt-1 text-sm font-semibold text-slate-700">{STATE_LABEL[m.report.state]}{m.report.dueAt ? ` · due ${new Date(m.report.dueAt).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : ""}</p>
        {!m.me.standby && m.report.state !== "not_yet" && <Link href={`/my-umpiring/report/${encodeURIComponent(m.fixtureId)}`} className="mt-2 inline-block rounded-lg bg-[var(--brand-frame,#06054e)] px-3 py-1.5 text-xs font-black text-white">{m.report.state === "submitted" ? "View report" : "Write report"}</Link>}
      </div>
    </div>
  );
}
