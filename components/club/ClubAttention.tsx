// The club home page's "needs attention" panel. Each line links to where it is fixed.
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Attention, ClubFacts } from "@/lib/clubs/dashboard";

interface Data { attention: Attention[]; allClear: string; upcoming: ClubFacts["matches"]; facts: ClubFacts }
const TONE = { urgent: "border-red-200 bg-red-50 text-red-800", soon: "border-amber-200 bg-amber-50 text-amber-900", info: "border-slate-200 bg-slate-50 text-slate-700" } as const;
const LEVEL = { ok: "Ready", tight: "Tight", short: "Short", forfeit: "Forfeit risk" } as const;

export default function ClubAttention({ clubId }: { clubId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [owing, setOwing] = useState<{ owingCents: number; overdueCents: number } | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`/api/admin/clubs/${encodeURIComponent(clubId)}/dashboard`, { credentials: "include" });
        if (!r.ok) throw new Error();
        const d = await r.json();
        if (alive) setData(d);
      } catch { if (alive) setFailed(true); }
      // Money is only for people who can see fees; ignore a refusal.
      try {
        const r = await fetch("/api/admin/fees-summary", { credentials: "include" });
        if (r.ok) { const d = await r.json(); if (alive) setOwing({ owingCents: d.summary?.outstandingCents ?? 0, overdueCents: d.summary?.overdueCents ?? 0 }); }
      } catch { /* not a treasurer */ }
    })();
    return () => { alive = false; };
  }, [clubId]);

  if (failed || !data) return null; // never block the dashboard

  const items = owing && owing.overdueCents > 0
    ? [...data.attention, { key: "overdue", level: "soon" as const, title: `$${Math.round(owing.overdueCents / 100).toLocaleString("en-AU")} overdue`, detail: `$${Math.round(owing.owingCents / 100).toLocaleString("en-AU")} owing in total.`, href: "/admin/finance-summary" }]
    : data.attention;

  return (
    <section aria-label="Needs attention" className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Needs your attention</h2>
        {data.facts.health && <Link href="/admin/club-health" className={`rounded-full px-3 py-1 text-xs font-black ${data.facts.health.score >= 85 ? "bg-emerald-100 text-emerald-800" : data.facts.health.score >= 65 ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800"}`}>Club health {data.facts.health.score}/100</Link>}
      </div>
      {items.length === 0 ? <p className="text-sm font-semibold text-emerald-700">{data.allClear}</p> : (
        <ul className="space-y-2">
          {items.map((a) => (
            <li key={a.key}>
              <Link href={a.href} className={`block rounded-xl border-2 p-3 transition-shadow hover:shadow-md ${TONE[a.level]}`}>
                <span className="block text-sm font-black">{a.title}</span>
                <span className="block text-xs font-semibold opacity-80">{a.detail}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data.upcoming.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-1 text-xs font-black uppercase tracking-wide text-slate-400">Next 7 days</h3>
          <ul className="divide-y divide-slate-100">
            {data.upcoming.map((m, i) => (
              <li key={i} className="flex items-center justify-between gap-2 py-1.5 text-sm font-semibold text-slate-700">
                <span className="min-w-0 truncate">{m.teamName} v {m.opponent} <span className="text-slate-400">· {m.when}</span></span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-black ${m.level === "ok" ? "bg-emerald-100 text-emerald-800" : m.level === "tight" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800"}`}>{LEVEL[m.level]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-3 text-xs font-black">
        <Link className="text-[var(--brand-ink,#06054e)] hover:underline" href={`/admin/clubs/${clubId}/team-outlook`}>Team outlook</Link>
        <Link className="text-[var(--brand-ink,#06054e)] hover:underline" href={`/admin/clubs/${clubId}/match-rosters`}>Match rosters</Link>
        <Link className="text-[var(--brand-ink,#06054e)] hover:underline" href="/admin/squads">Squads{data.facts.activeSquads ? ` (${data.facts.activeSquads})` : ""}</Link>
      </div>
    </section>
  );
}
