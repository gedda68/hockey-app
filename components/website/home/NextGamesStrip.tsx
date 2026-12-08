"use client";

// "Next games": the coming week's games in a sideways scroller, with a search on the left to narrow it to a division.

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { fuzzyMatch, nextWeek } from "@/lib/public/fuzzy";
import type { UpcomingLite } from "@/components/website/home/HomeDivisionExplorer";

export default function NextGamesStrip({ games, allHref }: { games: UpcomingLite[]; allHref: string }) {
  const [q, setQ] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const week = useMemo(() => nextWeek(games, new Date()), [games]);
  const shown = useMemo(() => week.filter((g) => fuzzyMatch(q, g.division)), [week, q]);
  const nudge = (dir: 1 | -1) => scroller.current?.scrollBy({ left: dir * 320, behavior: "smooth" });

  return (
    <section aria-label="Next games" className="rounded-3xl border border-white/20 bg-white/10 p-4 text-white shadow-lg backdrop-blur-md">
      <div className="flex flex-col gap-4 md:flex-row md:items-stretch">
        <div className="w-full shrink-0 md:w-56">
          <h2 className="text-xs font-black uppercase tracking-[0.25em] text-yellow-300">Next games</h2>
          <p className="mt-1 text-[11px] font-semibold text-white/70">The coming week, all divisions</p>
          <label className="relative mt-3 block">
            <span className="sr-only">Search divisions</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a division…"
              className="w-full rounded-xl border-0 bg-white py-2.5 pl-9 pr-3 text-sm font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-yellow-300"
            />
          </label>
          <Link href={allHref} className="mt-3 inline-block text-[10px] font-black uppercase tracking-widest text-yellow-300 hover:underline">All fixtures →</Link>
        </div>

        <div className="relative min-w-0 flex-1">
          {shown.length === 0 ? (
            <p className="flex h-full min-h-24 items-center justify-center rounded-2xl border border-dashed border-white/30 px-4 text-center text-sm font-bold text-white/80">
              {week.length === 0 ? "No games scheduled for the coming week." : `No games this week match “${q}”.`}
            </p>
          ) : (
            <>
              <div ref={scroller} className="flex snap-x gap-3 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:thin]">
                {shown.map((g) => {
                  const d = new Date(g.dateTime);
                  return (
                    <Link key={g.matchId} href={`/competitions/matches/${encodeURIComponent(g.matchId)}`} className="w-60 shrink-0 snap-start rounded-2xl bg-white p-3 text-slate-800 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                      <p className="truncate text-[10px] font-black uppercase tracking-widest text-[#06054e]">{g.division}</p>
                      <p className="mt-0.5 text-[11px] font-bold text-slate-500">
                        {d.toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                      </p>
                      <p className="mt-2 truncate text-sm font-black">{g.homeTeam.name}</p>
                      <p className="text-[10px] font-black uppercase text-slate-400">v</p>
                      <p className="truncate text-sm font-black">{g.awayTeam.name}</p>
                      {g.venue ? <p className="mt-2 truncate text-[11px] font-semibold text-slate-500">{g.venue}</p> : null}
                    </Link>
                  );
                })}
              </div>
              <button type="button" onClick={() => nudge(-1)} aria-label="Scroll games left" className="absolute -left-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-yellow-400 p-1.5 text-[#06054e] shadow md:block"><ChevronLeft className="h-4 w-4" /></button>
              <button type="button" onClick={() => nudge(1)} aria-label="Scroll games right" className="absolute -right-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-yellow-400 p-1.5 text-[#06054e] shadow md:block"><ChevronRight className="h-4 w-4" /></button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
