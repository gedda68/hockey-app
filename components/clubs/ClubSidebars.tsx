/* eslint-disable @next/next/no-img-element -- sponsor logos are remote URLs set by the club */
// components/clubs/ClubSidebars.tsx
// The two sidebars on every public club page. Left: sponsors. Right: next games (the whole upcoming week, scrolls
// after five) above the latest results. Every game links to its match page.

import Link from "next/link";
import { CalendarDays, Handshake, Trophy } from "lucide-react";
import type { SiteMatch } from "@/lib/public/clubSite";
import LiveScoresCard from "@/components/clubs/LiveScoresCard";
import type { ClubSidebarData } from "@/lib/public/clubSidebar";

const TZ = "Australia/Brisbane";
const day = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-AU", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }) : "");
const dayTime = (iso: string) => (iso ? new Date(iso).toLocaleString("en-AU", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

export const matchHref = (id: string) => `/competitions/matches/${encodeURIComponent(id)}`;

function Card({ icon, title, sub, action, children }: { icon: React.ReactNode; title: string; sub?: string; action?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-[#06054e]">{icon}{title}</h2>
          {sub && <p className="mt-0.5 text-xs font-semibold text-slate-400">{sub}</p>}
        </div>
        {action && <Link href={action.href} className="shrink-0 text-xs font-black uppercase tracking-wide text-slate-500 hover:text-[#06054e]">{action.label} →</Link>}
      </div>
      {children}
    </section>
  );
}

export function MatchRow({ m }: { m: SiteMatch }) {
  const done = m.homeScore != null && m.awayScore != null;
  const us = m.ours === "home" ? m.homeScore : m.awayScore;
  const them = m.ours === "home" ? m.awayScore : m.homeScore;
  const outcome = !done ? "" : (us as number) > (them as number) ? "W" : (us as number) < (them as number) ? "L" : "D";
  return (
    <li>
      <Link href={matchHref(m.id)} className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2.5 text-sm transition hover:bg-slate-100 hover:ring-1 hover:ring-slate-200">
        {done && <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black text-white ${outcome === "W" ? "bg-emerald-600" : outcome === "L" ? "bg-rose-600" : "bg-slate-500"}`}>{outcome}</span>}
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold text-slate-800">{m.home} <span className="font-normal text-slate-400">v</span> {m.away}</p>
          <p className="truncate text-xs text-slate-500">{m.division}{m.round ? ` · ${m.round}` : ""} · {done ? day(m.when) : dayTime(m.when)}{m.venue && !done ? ` · ${m.venue}` : ""}</p>
        </div>
        {done && <span className="shrink-0 font-black tabular-nums text-[#06054e]">{m.homeScore}–{m.awayScore}</span>}
      </Link>
    </li>
  );
}

export function ClubLeftSidebar({ data, base }: { data: ClubSidebarData; base: string }) {
  return (
    <div className="space-y-6">
      {data.nominations.length > 0 && (
        <section className="rounded-3xl border-2 border-emerald-200 bg-emerald-50 p-4" aria-label="Nominations open">
          <h2 className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-emerald-900"><Trophy size={14} />Nominations open</h2>
          <ul className="mt-2 space-y-2">
            {data.nominations.map((n) => (
              <li key={n.id} className="rounded-xl bg-white px-3 py-2 text-sm">
                <p className="font-bold leading-snug text-slate-800">{n.title}</p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="min-w-0 text-[11px] leading-tight text-slate-500">{n.scopeName && <>{n.scopeName}<br /></>}closes {day(n.closeDate)}</span>
                  <Link href="/nominate" className="shrink-0 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-black uppercase text-white hover:bg-emerald-800">Nominate</Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    <Card icon={<Handshake size={16} />} title="Our sponsors">
      {data.sponsors.length > 0 ? (
        <ul className="space-y-3">
          {data.sponsors.map((s) => {
            const inner = s.logoUrl
              ? <img src={s.logoUrl} alt={s.name} className="mx-auto h-16 w-auto max-w-full object-contain" />
              : <span className="block text-center text-sm font-black text-slate-700">{s.name}</span>;
            return (
              <li key={s.name} className="rounded-xl bg-slate-50 px-3 py-3 ring-1 ring-slate-100">
                {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer sponsored" aria-label={s.name} className="block">{inner}</a> : inner}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">Interested in supporting the club? <Link href={`${base}/contact`} className="font-bold text-[#06054e] hover:underline">Get in touch</Link>.</p>
      )}
    </Card>
    </div>
  );
}

export function ClubRightSidebar({ data, fixturesHref, clubKey }: { data: ClubSidebarData; fixturesHref: string; clubKey: string }) {
  const weekSub = data.nextWeekStart == null ? undefined : data.nextIsThisWeek ? "This week" : `Week of ${day(new Date(data.nextWeekStart + 3_600_000).toISOString())}`;
  return (
    <div className="space-y-6">
      <LiveScoresCard clubKey={clubKey} initial={data.live} />
      <Card icon={<CalendarDays size={16} />} title="Next games" sub={weekSub} action={{ href: fixturesHref, label: "Full fixture" }}>
        {data.next.length > 0
          ? <ul className="max-h-[20rem] space-y-2 overflow-y-auto pr-1">{data.next.map((m) => <MatchRow key={m.id} m={m} />)}</ul>
          : <p className="text-sm text-slate-500">No games scheduled yet.</p>}
      </Card>
      <Card icon={<Trophy size={16} />} title="Latest results" action={{ href: fixturesHref, label: "All" }}>
        {data.results.length > 0
          ? <ul className="space-y-2">{data.results.map((m) => <MatchRow key={m.id} m={m} />)}</ul>
          : <p className="text-sm text-slate-500">No results yet.</p>}
      </Card>
    </div>
  );
}
