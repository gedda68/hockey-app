"use client";

/**
 * NominationOpenBanner
 * Tells a member, on every admin page after they log in, that representative nominations are open for an age group
 * and which positions they can nominate for (player if eligible; coach, assistant coach, selector; manager for all members), with a link to the nomination page. Dismissible for the browser session (per age group).
 * Renders nothing for non-members, ineligible players, or while loading.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { Trophy, X, ChevronRight } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";

interface Option { ageGroup: string; season: string; tournamentTitle: string; daysRemaining: number; bannerPositions?: string[] }

const LABEL: Record<string, string> = { player: "Player", head_coach: "Coach", assistant_coach: "Assistant Coach", selector: "Selector", manager: "Manager" };
const ORDER = ["player", "head_coach", "assistant_coach", "selector", "manager"];
const labels = (o: Option) => ORDER.filter((p) => o.bannerPositions?.includes(p)).map((p) => LABEL[p]);
const list = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} or ${a[a.length - 1]}` : a[0]);

const KEY = "nomBannerDismissed";
function dismissedSet(): Set<string> {
  try { return new Set(JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as string[]); } catch { return new Set(); }
}

export default function NominationOpenBanner() {
  const { user } = useAuth();
  const [opts, setOpts] = useState<Option[]>([]);
  const isMember = Boolean(user?.memberId);

  useEffect(() => {
    if (!isMember) return;
    let live = true;
    fetch("/api/member/nomination-options", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { options?: Option[] } | null) => {
        if (!live || !d?.options) return;
        const hidden = dismissedSet();
        setOpts(d.options.filter((o) => labels(o).length > 0 && !hidden.has(`${o.season}:${o.ageGroup}`)));
      })
      .catch(() => { /* a banner must never block the page */ });
    return () => { live = false; };
  }, [isMember]);

  function dismiss(o: Option) {
    setOpts((p) => p.filter((x) => x !== o));
    try {
      const s = dismissedSet(); s.add(`${o.season}:${o.ageGroup}`);
      sessionStorage.setItem(KEY, JSON.stringify([...s]));
    } catch { /* storage unavailable: it will simply reappear next page */ }
  }

  if (!isMember || opts.length === 0) return null;
  return (
    <div className="border-b border-emerald-200" role="region" aria-label="Open nominations">
      {opts.map((o) => (
        <div key={`${o.season}:${o.ageGroup}`} className="flex items-center gap-3 px-4 py-3 bg-emerald-50 text-emerald-900">
          <Trophy className="w-4 h-4 text-emerald-600 flex-shrink-0" aria-hidden="true" />
          <div className="flex-1 min-w-0 text-sm">
            <span className="font-semibold">Nominations are open for {o.ageGroup} ({o.season}): </span>
            <span>{o.tournamentTitle !== "TBA" ? `${o.tournamentTitle}. ` : ""}You can nominate as {list(labels(o))}{o.daysRemaining <= 14 ? ` — closes in ${o.daysRemaining} day${o.daysRemaining === 1 ? "" : "s"}` : ""}.</span>
          </div>
          <Link href="/admin/nominate" className="flex-shrink-0 flex items-center gap-1 text-sm font-bold text-emerald-800 underline underline-offset-2 hover:text-emerald-900 whitespace-nowrap">
            Nominate now <ChevronRight className="w-3.5 h-3.5" />
          </Link>
          <button type="button" onClick={() => dismiss(o)} aria-label={`Dismiss ${o.ageGroup} nomination notice`} className="flex-shrink-0 p-1 rounded hover:bg-emerald-100 transition-colors">
            <X className="w-4 h-4 text-emerald-600" />
          </button>
        </div>
      ))}
    </div>
  );
}
