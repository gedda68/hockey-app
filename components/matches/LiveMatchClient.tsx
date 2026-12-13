"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import FollowButton from "@/components/follow/FollowButton";
import ShareButton from "@/components/shared/ShareButton";
import { scoreText } from "@/lib/share";
import { describeLiveEvent, isGoalKind, livePollMs, mergeLiveEvents, type LiveFeed } from "@/lib/public/liveFeed";

/** The public live view of a match: big score, game minute and a ticker of what just happened. */
export default function LiveMatchClient({
  fixtureId,
  initial,
  colors,
}: {
  fixtureId: string;
  initial: LiveFeed;
  colors: { home: string | null; away: string | null };
}) {
  const [feed, setFeed] = useState<LiveFeed>(initial);
  const [events, setEvents] = useState(initial.events);
  const [offline, setOffline] = useState(false);
  const lastId = useRef<string | null>(initial.lastEventId);

  const everyMs = livePollMs(feed.status);
  useEffect(() => {
    if (everyMs == null) return undefined;
    const tick = async () => {
      try {
        const qs = new URLSearchParams(window.location.search);
        if (lastId.current) qs.set("since", lastId.current);
        const res = await fetch(`/api/public/live/${encodeURIComponent(fixtureId)}?${qs.toString()}`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as LiveFeed;
        lastId.current = next.lastEventId;
        setFeed(next);
        setEvents((have) => mergeLiveEvents(have, next.events));
        setOffline(false);
      } catch {
        setOffline(true);
      }
    };
    const id = window.setInterval(() => void tick(), everyMs);
    return () => window.clearInterval(id);
  }, [fixtureId, everyMs]);

  const newest = [...events].reverse();
  const side = (t: LiveFeed["home"], color: string | null, align: string) => (
    <div className={`flex min-w-0 flex-1 flex-col items-center gap-2 ${align}`}>
      <div className="h-1.5 w-16 rounded-full" style={{ background: color ?? "rgba(255,255,255,.3)" }} />
      <p className="text-center text-lg font-black leading-tight sm:text-2xl">{t.name}</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-[var(--brand-frame,#06054e)] via-slate-900 to-slate-800 px-4 py-8 text-white">
      <div className="mx-auto max-w-3xl">
        <Link href={`/competitions/matches/${encodeURIComponent(fixtureId)}`} className="text-sm font-bold text-white/70 hover:text-white">
          ← Full match centre
        </Link>

        <div className="mt-4 rounded-3xl border border-white/10 bg-white/5 p-6">
          <div className="flex items-center justify-between text-xs font-black uppercase tracking-widest text-white/60">
            <span>{feed.division}{feed.venue ? ` · ${feed.venue}` : ""}</span>
            {feed.status === "live" ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-red-600 px-3 py-1 text-white">
                <span className="h-2 w-2 animate-pulse rounded-full bg-white" /> Live {feed.clock}
              </span>
            ) : (
              <span className="rounded-full border border-white/20 px-3 py-1">{feed.status === "final" ? "Full time" : "Not started"}</span>
            )}
          </div>

          {feed.disputed && <p role="status" className="mt-3 rounded-xl bg-amber-400/20 px-3 py-2 text-xs font-black text-amber-200">This result is under review.</p>}

          <div className="mt-6 flex items-center gap-3">
            {side(feed.home, colors.home, "")}
            <p aria-label="Score" className="shrink-0 text-6xl font-black italic tabular-nums sm:text-7xl">
              {feed.home.score ?? "-"}<span className="px-1 text-white/40">:</span>{feed.away.score ?? "-"}
            </p>
            {side(feed.away, colors.away, "")}
          </div>
          {feed.shootout ? <p className="mt-3 text-center text-sm font-black text-yellow-200">Shootout {feed.shootout.home}-{feed.shootout.away}</p> : null}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <ShareButton title={`${feed.home.name} v ${feed.away.name}`} text={scoreText({ home: feed.home.name, away: feed.away.name, homeScore: feed.home.score, awayScore: feed.away.score, status: feed.status === "final" ? "Full time" : feed.status === "live" ? "Live" : "", disputed: feed.disputed })} />
          <FollowButton kind="match" targetId={feed.fixtureId} label="This match" />
          {feed.home.id ? <FollowButton kind="team" targetId={feed.home.id} label={feed.home.name} /> : null}
          {feed.away.id ? <FollowButton kind="team" targetId={feed.away.id} label={feed.away.name} /> : null}
        </div>

        {offline ? <p className="mt-3 text-center text-xs font-bold text-amber-300">Connection lost. Trying again…</p> : null}

        <h2 className="mt-8 text-sm font-black uppercase tracking-widest text-white/60">Match feed</h2>
        {newest.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-white/70">
            {feed.status === "scheduled" ? "This page updates by itself once the match starts." : "Nothing recorded yet."}
          </p>
        ) : (
          <ul className="mt-3 space-y-2" aria-live="polite">
            {newest.map((e) => {
              const d = describeLiveEvent(e);
              return (
                <li key={e.eventId} className={`flex items-start gap-3 rounded-2xl border p-3 ${isGoalKind(e.kind) ? "border-emerald-400/40 bg-emerald-500/10" : "border-white/10 bg-black/20"}`}>
                  <span className="w-12 shrink-0 text-right text-sm font-black tabular-nums text-white/70">{e.minute != null ? `${e.minute}'` : ""}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-black">{d.title}{e.teamName && d.detail !== e.teamName ? <span className="font-bold text-white/60"> · {e.teamName}</span> : null}</p>
                    {d.detail ? <p className="text-sm text-white/80">{d.detail}</p> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
