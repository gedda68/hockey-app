// The association home page's "needs attention", "coming up" and numbers (this season and all time).
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { daysText, type AssocAttention, type AssocFacts } from "@/lib/associations/dashboard";

const TONE = { urgent: "border-red-200 bg-red-50 text-red-800", soon: "border-amber-200 bg-amber-50 text-amber-900", info: "border-slate-200 bg-slate-50 text-slate-700" } as const;
const card = "rounded-2xl border border-slate-100 bg-white p-5 shadow-sm";
const n = (v: number) => v.toLocaleString("en-AU");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "Australia/Brisbane" });

function Row({ label, now, all }: { label: string; now: number; all: number }) {
  return <tr className="border-t border-slate-100"><th scope="row" className="py-1.5 pr-3 text-left text-sm font-bold text-slate-700">{label}</th><td className="py-1.5 pr-3 text-right text-sm font-black text-[var(--brand-ink,#06054e)]">{n(now)}</td><td className="py-1.5 text-right text-sm font-semibold text-slate-500">{n(all)}</td></tr>;
}

export default function AssociationAttention({ associationId }: { associationId: string }) {
  const [data, setData] = useState<{ facts: AssocFacts; attention: AssocAttention[] } | null>(null);
  const [owing, setOwing] = useState<{ owingCents: number; overdueCents: number } | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`/api/admin/associations/${encodeURIComponent(associationId)}/dashboard`, { credentials: "include" });
        if (r.ok && alive) setData(await r.json());
      } catch { /* never block the dashboard */ }
      try {
        const r = await fetch("/api/admin/fees-summary", { credentials: "include" });
        if (r.ok) { const d = await r.json(); if (alive) setOwing({ owingCents: d.summary?.outstandingCents ?? 0, overdueCents: d.summary?.overdueCents ?? 0 }); }
      } catch { /* not a treasurer */ }
    })();
    return () => { alive = false; };
  }, [associationId]);

  if (!data) return null;
  const { facts, attention } = data;
  const items = owing && owing.overdueCents > 0
    ? [...attention, { key: "overdue", level: "soon" as const, title: `$${Math.round(owing.overdueCents / 100).toLocaleString("en-AU")} of member fees overdue`, detail: `$${Math.round(owing.owingCents / 100).toLocaleString("en-AU")} owing in total.`, href: "/admin/finance-summary" }]
    : attention;
  const ahead = [
    ...facts.meetings.map((m) => ({ k: `m${m.meetingId}`, icon: "🏛️", title: m.title, at: m.at, daysAway: m.daysAway, href: "/admin/meetings" })),
    ...facts.tournaments.map((t) => ({ k: `t${t.tournamentId}`, icon: "🏆", title: t.title, at: t.startDate, daysAway: t.daysAway, href: "/admin/tournaments" })),
    ...facts.events.map((e) => ({ k: `e${e.id}`, icon: "📅", title: e.name, at: e.at, daysAway: e.daysAway, href: "/admin/events" })),
  ].sort((a, b) => a.daysAway - b.daysAway).slice(0, 8);
  const s = facts.stats;

  return (
    <section aria-label="Association overview" className="grid gap-4 lg:grid-cols-2">
      <div className={card}>
        <h2 className="mb-3 text-lg font-black text-[var(--brand-ink,#06054e)]">Needs your attention</h2>
        {items.length === 0 ? <p className="text-sm font-semibold text-emerald-700">Nothing needs attention right now.</p> : (
          <ul className="space-y-2">
            {items.map((a) => (
              <li key={a.key}><Link href={a.href} className={`block rounded-xl border-2 p-3 hover:shadow-md ${TONE[a.level]}`}><span className="block text-sm font-black">{a.title}</span><span className="block text-xs font-semibold opacity-80">{a.detail}</span></Link></li>
            ))}
          </ul>
        )}
      </div>

      <div className={card}>
        <h2 className="mb-3 text-lg font-black text-[var(--brand-ink,#06054e)]">Coming up</h2>
        {ahead.length === 0 ? <p className="text-sm font-semibold text-slate-500">No meetings, tournaments or events scheduled.</p> : (
          <ul className="divide-y divide-slate-100">
            {ahead.map((a) => (
              <li key={a.k}><Link href={a.href} className="flex items-start gap-3 py-2 hover:bg-slate-50"><span aria-hidden className="text-xl">{a.icon}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-black text-slate-800">{a.title}</span><span className="block text-xs font-semibold text-slate-500">{day(a.at)} · {daysText(a.daysAway)}</span></span></Link></li>
            ))}
          </ul>
        )}
      </div>

      <div className={`${card} lg:col-span-2`}>
        <h2 className="mb-2 text-lg font-black text-[var(--brand-ink,#06054e)]">The numbers</h2>
        <table className="w-full">
          <thead><tr><th className="text-left text-[11px] font-black uppercase tracking-wide text-slate-400">&nbsp;</th><th className="text-right text-[11px] font-black uppercase tracking-wide text-slate-400">{s.season}</th><th className="text-right text-[11px] font-black uppercase tracking-wide text-slate-400">All time</th></tr></thead>
          <tbody>
            <Row label="Members" now={s.membersNow} all={s.membersAllTime} />
            <Row label="Competitions" now={s.competitionsNow} all={s.competitionsAllTime} />
            <Row label="Matches played" now={s.matchesPlayedNow} all={s.matchesPlayedAllTime} />
          </tbody>
        </table>
        {s.registrationsNow !== undefined && s.registrationsLastSeason !== undefined && (
          <p className="mt-2 text-sm font-bold text-slate-700">
            Registrations: {n(s.registrationsNow)} so far this season, {n(s.registrationsLastSeason)} last season in full
            {s.registrationsLastSeason > 0 ? <span className="text-slate-500"> ({Math.round((s.registrationsNow / s.registrationsLastSeason) * 100)}% of last season)</span> : null}.
          </p>
        )}
        <p className="mt-2 text-xs font-semibold text-slate-500">{n(s.clubs)} clubs · {n(s.teams)} teams · {n(s.seasonsRun)} seasons run. Members this season are those currently financial; all time is everyone ever on the books.</p>
      </div>
    </section>
  );
}
