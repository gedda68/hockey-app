"use client";

import { useEffect, useRef, useState } from "react";
import { describeLiveEvent, livePollMs, type LiveFeed, type LiveFeedEvent } from "@/lib/public/liveFeed";
import { BANNER_KINDS, type OverlayOptions } from "@/lib/public/overlayOptions";

const POS_CLASS: Record<OverlayOptions["pos"], string> = {
  "top-left": "left-4 top-4 origin-top-left",
  "top-center": "left-1/2 top-4 -translate-x-1/2 origin-top",
  "bottom-left": "bottom-4 left-4 origin-bottom-left",
  "bottom-center": "bottom-4 left-1/2 -translate-x-1/2 origin-bottom",
};

/** Scoreboard for streams: team colours, score and clock, with a banner that flashes goals and cards. */
export default function StreamOverlayClient({
  fixtureId,
  initial,
  colors,
  options,
}: {
  fixtureId: string;
  initial: LiveFeed;
  colors: { home: string; away: string };
  options: OverlayOptions;
}) {
  const [feed, setFeed] = useState(initial);
  const [banner, setBanner] = useState<LiveFeedEvent | null>(null);
  const lastId = useRef<string | null>(initial.lastEventId);
  const hide = useRef<number | null>(null);

  // Streaming software wants a see-through page.
  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
  }, []);

  // The overlay asks a little more often than the public page, and keeps going until the stream is closed.
  const everyMs = feed.status === "final" ? 30000 : (livePollMs(feed.status) ?? 5000) / (feed.status === "live" ? 2 : 1);
  useEffect(() => {
    const tick = async () => {
      try {
        const q = lastId.current ? `?since=${encodeURIComponent(lastId.current)}` : "";
        const res = await fetch(`/api/public/live/${encodeURIComponent(fixtureId)}${q}`, { cache: "no-store" });
        if (!res.ok) return;
        const next = (await res.json()) as LiveFeed;
        lastId.current = next.lastEventId;
        setFeed(next);
        const flash = [...next.events].reverse().find((e) => BANNER_KINDS.includes(e.kind));
        if (flash && options.banner) {
          setBanner(flash);
          if (hide.current) window.clearTimeout(hide.current);
          hide.current = window.setTimeout(() => setBanner(null), 9000);
        }
      } catch {
        /* keep showing the last score */
      }
    };
    const id = window.setInterval(() => void tick(), everyMs);
    return () => {
      window.clearInterval(id);
      if (hide.current) window.clearTimeout(hide.current);
    };
  }, [fixtureId, everyMs, options.banner]);

  const d = banner ? describeLiveEvent(banner) : null;
  const cell = (name: string, color: string, score: number | null) => (
    <div className="flex items-stretch">
      <div className="flex items-center px-4 py-2 text-lg font-black uppercase tracking-wide text-white" style={{ background: color }}>{name}</div>
      <div className="flex min-w-[3rem] items-center justify-center bg-white px-3 text-3xl font-black tabular-nums text-slate-900">{score ?? "-"}</div>
    </div>
  );

  return (
    <div className={`fixed ${POS_CLASS[options.pos]} font-sans`} style={{ transform: `scale(${options.scale})` }}>
      <div className="flex items-stretch overflow-hidden rounded-xl shadow-2xl">
        {cell(feed.home.name, colors.home, feed.home.score)}
        <div className="flex min-w-[4.5rem] items-center justify-center bg-slate-900 px-3 text-sm font-black text-white">
          {feed.status === "live" ? <span className="flex items-center gap-1.5"><span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />{feed.clock}</span> : feed.status === "final" ? "FT" : "vs"}
        </div>
        <div className="flex flex-row-reverse items-stretch">
          <div className="flex items-center px-4 py-2 text-lg font-black uppercase tracking-wide text-white" style={{ background: colors.away }}>{feed.away.name}</div>
          <div className="flex min-w-[3rem] items-center justify-center bg-white px-3 text-3xl font-black tabular-nums text-slate-900">{feed.away.score ?? "-"}</div>
        </div>
      </div>
      {d && banner ? (
        <div className="mt-1 overflow-hidden rounded-xl bg-slate-900/95 px-4 py-2 text-white shadow-2xl">
          <p className="text-sm font-black uppercase tracking-widest text-emerald-300">{d.title}{banner.minute != null ? ` · ${banner.minute}'` : ""}</p>
          <p className="text-base font-bold">{d.detail || banner.teamName}</p>
        </div>
      ) : null}
    </div>
  );
}
