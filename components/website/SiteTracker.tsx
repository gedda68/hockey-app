"use client";
// Counts page views and outbound link clicks for the club or association whose site this is. Daily counts only;
// nothing identifies the visitor. Sponsor strip clicks are counted separately.
import { useEffect } from "react";
import { usePathname } from "next/navigation";

function send(body: Record<string, unknown>) {
  const payload = JSON.stringify(body);
  try {
    if (navigator.sendBeacon && navigator.sendBeacon("/api/public/site-event", new Blob([payload], { type: "application/json" }))) return;
  } catch { /* fall through */ }
  void fetch("/api/public/site-event", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, keepalive: true }).catch(() => {});
}

export default function SiteTracker() {
  const pathname = usePathname();
  useEffect(() => { if (pathname) send({ kind: "page", path: pathname }); }, [pathname]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.origin === window.location.origin || !/^https?:$/.test(a.protocol)) return;
      send({ kind: "link", url: a.href, label: (a.textContent ?? "").trim().slice(0, 120) });
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);
  return null;
}

/** On a player's public profile: counts the view against the player, with the division they last played in. */
export function PlayerViewBeacon({ memberId, name, division }: { memberId: string; name: string; division?: string }) {
  useEffect(() => { send({ kind: "player", memberId, label: name, division }); }, [memberId, name, division]);
  return null;
}
