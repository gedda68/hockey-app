"use client";

import { useEffect, useState } from "react";

export const FOLLOWS_CHANGED = "follows-changed";
const POLL_MS = 45_000;

/** A small red count of unread live updates, for the "Following" menu item. Shows nothing when there are none. */
export default function FollowingBadge({ endpoint = "/api/member/follows/count", label = "new live updates" }: { endpoint?: string; label?: string }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let live = true;
    const load = () => {
      fetch(endpoint, { credentials: "include", cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => { if (live && j) setCount(Number(j.count) || 0); })
        .catch(() => undefined);
    };
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, POLL_MS);
    window.addEventListener(FOLLOWS_CHANGED, load);
    window.addEventListener("chat-read", load);
    return () => { live = false; clearInterval(t); window.removeEventListener(FOLLOWS_CHANGED, load); window.removeEventListener("chat-read", load); };
  }, [endpoint]);

  if (count <= 0) return null;
  return (
    <span aria-label={`${count} ${label}`} className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-black text-white">
      {count > 99 ? "99+" : count}
    </span>
  );
}
