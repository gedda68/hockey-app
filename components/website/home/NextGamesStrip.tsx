"use client";

// "Next games": the coming week's games in a sideways scroller, with a search on the left to narrow it to a division.

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { nextWeek } from "@/lib/public/fuzzy";
import DivisionCombobox from "@/components/website/home/DivisionCombobox";
import type { UpcomingLite } from "@/components/website/home/HomeDivisionExplorer";

/** Club logo (or an initial when there isn't one) beside the team name. */
function TeamRow({ team, className = "" }: { team: { name: string; icon?: string }; className?: string }) {
  const isImg = Boolean(team.icon && /^(\/|https?:)/.test(team.icon));
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-xs font-black text-slate-500">
        {isImg ? (
          // eslint-disable-next-line @next/next/no-img-element -- club logo URL
          <img src={team.icon} alt="" className="h-full w-full object-contain" />
        ) : (
          team.icon || team.name.charAt(0)
        )}
      </span>
      <span className="truncate text-sm font-black">{team.name}</span>
    </div>
  );
}

export default function NextGamesStrip({ games, divisions = [], allHref }: { games: UpcomingLite[]; divisions?: string[]; allHref: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const scroller = useRef<HTMLDivElement>(null);
  const week = useMemo(() => nextWeek(games, new Date(now)), [games, now]);
  // Every current division (from the ladders and from scheduled games), A–Z, narrowed as you type.
  const allDivisions = useMemo(() => [...new Set([...divisions, ...games.map((g) => g.division)].filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [divisions, games]);
  const options = useMemo(() => allDivisions.map((d) => ({ id: d, label: d })), [allDivisions]);
  // A chosen division shows all of its forthcoming games; otherwise the coming week across every division.
  const shown = useMemo(
    () => (picked
      ? games.filter((g) => g.division === picked && new Date(g.dateTime).getTime() >= now - 3 * 3600_000).sort((a, b) => +new Date(a.dateTime) - +new Date(b.dateTime))
      : week),
    [games, week, picked, now],
  );
  const choose = (d: string | null) => { setPicked(d); scroller.current?.scrollTo({ left: 0 }); };
  const nudge = (dir: 1 | -1) => scroller.current?.scrollBy({ left: dir * 320, behavior: "smooth" });

  return (
    <section aria-label="Next games" className="rounded-3xl border border-white/20 bg-white/10 p-4 text-white shadow-lg backdrop-blur-md">
      <div className="flex flex-col gap-4 md:flex-row md:items-stretch">
        <div className="w-full shrink-0 md:w-56">
          <h2 className="text-xs font-black uppercase tracking-[0.25em] text-[var(--brand-accent)]">Next games</h2>
          <p className="mt-1 text-[11px] font-semibold text-white/70">{picked ? `Forthcoming games · ${picked}` : "The coming week, all divisions"}</p>
          <div className="mt-3">
            <DivisionCombobox options={options} selectedId={picked} onSelect={(d) => choose(d)} />
          </div>
          {picked && (
            <button type="button" onClick={() => choose(null)} className="mt-2 inline-flex items-center gap-1 rounded-full bg-[var(--brand-accent)] px-3 py-1 text-[11px] font-black uppercase text-[var(--brand-ink)]">
              {picked} <X className="h-3 w-3" aria-label="Show all divisions" />
            </button>
          )}
          <Link href={allHref} className="mt-3 inline-block text-[10px] font-black uppercase tracking-widest text-[var(--brand-accent)] hover:underline">All fixtures →</Link>
        </div>

        <div className="relative min-w-0 flex-1">
          {shown.length === 0 ? (
            <p className="flex h-full min-h-24 items-center justify-center rounded-2xl border border-dashed border-white/30 px-4 text-center text-sm font-bold text-white/80">
              {picked ? `No forthcoming games for ${picked}.` : "No games scheduled for the coming week."}
            </p>
          ) : (
            <>
              <div ref={scroller} className="flex snap-x gap-3 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:thin]">
                {shown.map((g) => {
                  const d = new Date(g.dateTime);
                  return (
                    <Link key={g.matchId} href={`/competitions/matches/${encodeURIComponent(g.matchId)}`} className="w-60 shrink-0 snap-start rounded-2xl bg-white p-3 text-slate-800 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                      <p className="truncate text-[10px] font-black uppercase tracking-widest text-[var(--brand-ink)]">{g.division}</p>
                      <p className="mt-0.5 text-[11px] font-bold text-slate-500">
                        {d.toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                      </p>
                      <TeamRow team={g.homeTeam} className="mt-2" />
                      <p className="pl-9 text-[10px] font-black uppercase leading-none text-slate-400">v</p>
                      <TeamRow team={g.awayTeam} />
                      {g.venue ? <p className="mt-2 truncate text-[11px] font-semibold text-slate-500">{g.venue}</p> : null}
                    </Link>
                  );
                })}
              </div>
              <button type="button" onClick={() => nudge(-1)} aria-label="Scroll games left" className="absolute left-1 top-1/2 hidden -translate-y-1/2 rounded-full bg-[var(--brand-accent)] p-1.5 text-[var(--brand-ink)] shadow md:block"><ChevronLeft className="h-4 w-4" /></button>
              <button type="button" onClick={() => nudge(1)} aria-label="Scroll games right" className="absolute right-1 top-1/2 hidden -translate-y-1/2 rounded-full bg-[var(--brand-accent)] p-1.5 text-[var(--brand-ink)] shadow md:block"><ChevronRight className="h-4 w-4" /></button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
