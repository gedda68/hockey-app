"use client";

// "Next games": the coming week's games in a sideways scroller, with a search on the left to narrow it to a division.

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { nextWeek } from "@/lib/public/fuzzy";
import DivisionCombobox from "@/components/website/home/DivisionCombobox";
import type { UpcomingLite } from "@/components/website/home/HomeDivisionExplorer";

/** Club logo, or the club's first letter when there is no logo or it fails to load; the name is the hover tip and the accessible label. */
function TeamBadge({ team }: { team: { name: string; icon?: string } }) {
  const [broken, setBroken] = useState(false);
  const isImg = Boolean(team.icon && /^(\/|https?:)/.test(team.icon)) && !broken;
  return (
    <span role="img" aria-label={team.name} title={team.name} className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-sm font-black text-slate-500">
      {isImg ? (
        // eslint-disable-next-line @next/next/no-img-element -- club logo URL
        <img src={team.icon} alt="" width={36} height={36} onError={() => setBroken(true)} className="h-9 w-9 object-contain" />
      ) : (
        (team.icon && !/^(\/|https?:)/.test(team.icon) ? team.icon : team.name).charAt(0)
      )}
    </span>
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
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="text-xs font-black uppercase tracking-[0.25em] text-[var(--brand-accent)]">Next games</h2>
          <p className="mt-0.5 truncate text-[11px] font-semibold text-white/70">{picked ? `Forthcoming games · ${picked}` : "The coming week, all divisions"}</p>
        </div>
        <div className="w-full sm:w-64 sm:flex-none">
          <DivisionCombobox options={options} selectedId={picked} onSelect={(d) => choose(d)} />
        </div>
        {picked && (
          <button type="button" onClick={() => choose(null)} className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1.5 text-[11px] font-black uppercase text-white hover:bg-white/30">
            {picked} <X className="h-3 w-3" aria-label="Show all divisions" />
          </button>
        )}
        <Link href={allHref} className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-accent)] px-3.5 py-1.5 text-[11px] font-black uppercase tracking-wider text-[var(--brand-ink)] shadow-sm transition hover:brightness-95">All fixtures <ChevronRight className="h-3.5 w-3.5" aria-hidden /></Link>
        {shown.length > 0 && (
          <span className="hidden gap-1 md:flex">
            <button type="button" onClick={() => nudge(-1)} aria-label="Scroll games left" className="rounded-full bg-white/20 p-1.5 text-white hover:bg-white/30"><ChevronLeft className="h-4 w-4" /></button>
            <button type="button" onClick={() => nudge(1)} aria-label="Scroll games right" className="rounded-full bg-white/20 p-1.5 text-white hover:bg-white/30"><ChevronRight className="h-4 w-4" /></button>
          </span>
        )}
      </div>

      <div className="mt-3 min-w-0">
        {shown.length === 0 ? (
          <p className="flex min-h-20 items-center justify-center rounded-2xl border border-dashed border-white/30 px-4 text-center text-sm font-bold text-white/80">
            {picked ? `No forthcoming games for ${picked}.` : "No games scheduled for the coming week."}
          </p>
        ) : (
          <div ref={scroller} className="flex snap-x gap-3 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:thin]">
            {shown.map((g) => {
              const d = new Date(g.dateTime);
              return (
                <Link key={g.matchId} href={`/competitions/matches/${encodeURIComponent(g.matchId)}`} aria-label={`${g.homeTeam.name} v ${g.awayTeam.name}, ${g.division}`} className="w-44 shrink-0 snap-start rounded-2xl bg-white p-3 text-slate-800 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-[10px] font-black uppercase tracking-widest text-[var(--brand-ink)]">{g.division}</span>
                    <span className="shrink-0 text-[9px] font-bold text-slate-500">
                      {d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })} {d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(" ", "")}
                    </span>
                  </p>
                  <div className="mt-2 flex items-center justify-between">
                    <TeamBadge team={g.homeTeam} />
                    <span className="text-[10px] font-black uppercase text-slate-400" aria-hidden>v</span>
                    <TeamBadge team={g.awayTeam} />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
