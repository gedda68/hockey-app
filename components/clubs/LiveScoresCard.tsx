"use client";
/* eslint-disable @next/next/no-img-element -- club logos are remote URLs set by each club */

// Compact live scores for a club's games in progress (a notice when none are on): logo v logo, running score, game minute and the grade.
// Starts from server data, then re-checks every 30 seconds (every minute while nothing is live) and ticks the minute.

import { useEffect, useState } from "react";
import Link from "next/link";
import type { LiveMatch, LiveSide } from "@/lib/public/clubLive";
import { liveMinute } from "@/lib/public/liveClock";

const matchHref = (id: string) => `/competitions/matches/${encodeURIComponent(id)}`;

function Crest({ side }: { side: LiveSide }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1">
      {side.icon
        ? <img src={side.icon} alt="" className="h-9 w-9 rounded-full bg-white/90 object-contain p-0.5" />
        : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[10px] font-black text-red-700">{side.name.trim().slice(0, 2).toUpperCase()}</span>}
      <span className="w-full truncate text-center text-[11px] font-bold leading-tight">{side.name}</span>
    </div>
  );
}

export default function LiveScoresCard({ clubKey, initial, fixturesHref }: { clubKey: string; initial: LiveMatch[]; fixturesHref: string }) {
  const [live, setLive] = useState<LiveMatch[]>(initial);
  const [now, setNow] = useState(() => new Date().getTime());

  useEffect(() => {
    let stop = false;
    const tick = setInterval(() => setNow(new Date().getTime()), 15_000);
    const poll = async () => {
      try {
        const res = await fetch(`/api/public/clubs/${encodeURIComponent(clubKey)}/live`, { cache: "no-store" });
        if (res.ok && !stop) setLive(((await res.json()) as { live: LiveMatch[] }).live ?? []);
      } catch { /* keep what we have */ }
    };
    const every = setInterval(() => { if (document.visibilityState === "visible") void poll(); }, live.length ? 30_000 : 60_000);
    return () => { stop = true; clearInterval(tick); clearInterval(every); };
  }, [clubKey, live.length]);

  return (
    <section aria-label="Live scores" className="rounded-3xl bg-gradient-to-br from-red-600 to-red-800 p-3 text-white shadow-md">
      <h2 className="mb-2 flex items-center gap-2 px-1 text-xs font-black uppercase tracking-widest">
        <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" /></span>
        Live now
      </h2>
      {live.length === 0 ? (
        <div role="status" className="rounded-2xl bg-white/10 px-3 py-3 text-center">
          <p className="text-sm font-bold">No games are live right now</p>
          <Link href={fixturesHref} className="mt-1 inline-block text-xs font-black uppercase tracking-wide text-white/85 underline hover:text-white">See this week&rsquo;s fixtures</Link>
        </div>
      ) : (
      <ul className="max-h-[14rem] space-y-2 overflow-y-auto pr-1">
        {live.map((m) => (
          <li key={m.id}>
            <Link href={matchHref(m.id)} className="block rounded-2xl bg-white/10 px-2 py-2 transition hover:bg-white/20">
              <p className="mb-1 truncate text-center text-[10px] font-black uppercase tracking-wide text-white/85">{m.label}</p>
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <Crest side={m.home} />
                <div className="rounded-xl bg-white px-3 py-1 text-center text-slate-900">
                  <p className="text-lg font-black tabular-nums leading-tight">{m.homeScore} - {m.awayScore}</p>
                  <p className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-600"><span className="h-2 w-2 rounded-full border-2 border-orange-500" />{liveMinute(m.start, now)}</p>
                </div>
                <Crest side={m.away} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
      )}
    </section>
  );
}
