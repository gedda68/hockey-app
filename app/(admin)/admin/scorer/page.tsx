// Matches to score today, for the phone scorer screen.

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2, MapPin } from "lucide-react";

import PageHeader from "@/components/admin/PageHeader";

type Row = {
  seasonCompetitionId: string; fixtureId: string; competitionName: string; round: number | null; scheduledStart: string | null;
  venueName: string | null; status: string; resultApproved: boolean; homeTeamName: string; awayTeamName: string;
  score: { home: number; away: number }; eventCount: number;
};

const dayBounds = (offset: number) => {
  const a = new Date();
  a.setHours(0, 0, 0, 0);
  a.setDate(a.getDate() + offset);
  const b = new Date(a);
  b.setHours(23, 59, 59, 999);
  return { from: a, to: b };
};

const DAYS = [{ label: "Yesterday", offset: -1 }, { label: "Today", offset: 0 }, { label: "Tomorrow", offset: 1 }];

export default function ScorerListPage() {
  const [offset, setOffset] = useState(0);
  // Results are kept with the day they are for, so a change of day shows "loading" without resetting state in an effect.
  const [data, setData] = useState<{ offset: number; rows: Row[]; error: string | null } | null>(null);

  useEffect(() => {
    let live = true;
    const { from, to } = dayBounds(offset);
    fetch(`/api/admin/scorer/fixtures?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`, { credentials: "include" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        return r.ok ? { offset, rows: (j.fixtures ?? []) as Row[], error: null } : { offset, rows: [] as Row[], error: (j.error as string) || "Couldn't load the matches." };
      })
      .catch(() => ({ offset, rows: [] as Row[], error: "Couldn't reach the server. Check your connection and try again." }))
      .then((d) => { if (live) setData(d); });
    return () => { live = false; };
  }, [offset]);

  const ready = data?.offset === offset;
  const rows = ready ? data.rows : null;
  const error = ready ? data.error : null;

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <PageHeader eyebrow="Match day" title="Score a match" subtitle="Pick the match you're scoring. Goals, assists, cards and penalty corners are recorded as they happen." />

      <div className="flex gap-2">
        {DAYS.map((d) => (
          <button key={d.offset} onClick={() => setOffset(d.offset)} className={`flex-1 rounded-xl border-2 px-3 py-3 text-sm font-bold ${offset === d.offset ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700"}`}>
            {d.label}
          </button>
        ))}
      </div>

      {error && <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {rows === null && <p className="flex items-center gap-2 p-6 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading matches…</p>}
      {rows?.length === 0 && !error && (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-slate-600">No matches for you to score {offset === 0 ? "today" : offset < 0 ? "yesterday" : "tomorrow"}. If you expected one, ask your association to appoint you to it.</p>
      )}

      <ul className="space-y-3">
        {rows?.map((m) => {
          const live = m.status === "in_progress" || (m.eventCount > 0 && m.status !== "completed");
          return (
            <li key={m.fixtureId}>
              <Link href={`/admin/scorer/${encodeURIComponent(m.seasonCompetitionId)}/${encodeURIComponent(m.fixtureId)}`} className="block rounded-2xl border-2 border-slate-100 bg-white p-4 shadow-sm active:bg-slate-50">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>{m.competitionName}{m.round != null ? ` · Round ${m.round}` : ""}</span>
                  <span>{m.scheduledStart ? new Date(m.scheduledStart).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }) : ""}</span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-3 text-base font-bold text-slate-900">
                  <span className="min-w-0 flex-1 truncate">{m.homeTeamName}</span>
                  <span className="rounded-lg bg-slate-900 px-3 py-1 text-lg tabular-nums text-white">{m.score.home} – {m.score.away}</span>
                  <span className="min-w-0 flex-1 truncate text-right">{m.awayTeamName}</span>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                  <span className="flex items-center gap-1">{m.venueName && <><MapPin className="h-3 w-3" />{m.venueName}</>}</span>
                  <span className={`rounded-full px-2 py-0.5 font-bold ${m.resultApproved ? "bg-emerald-100 text-emerald-800" : live ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>
                    {m.resultApproved ? "Result approved" : live ? "In progress" : m.status === "completed" ? "Finished" : "Not started"}
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
