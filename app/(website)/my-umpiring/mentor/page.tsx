"use client";

/** /my-umpiring/mentor — recent matches a mentor can write reports on. */

import { useEffect, useState } from "react";
import Link from "next/link";

type M = { fixtureId: string; round: number | null; scheduledStart: string | null; venueName: string | null; umpires: { umpireId: string; name: string; role: string; status: string }[] };

export default function MentorMatchesPage() {
  const [matches, setMatches] = useState<M[] | null>(null);
  const [mentor, setMentor] = useState(true);
  useEffect(() => { (async () => {
    const r = await fetch("/api/member/mentor-reports?view=matches");
    const j = await r.json().catch(() => ({}));
    setMentor(r.ok && j.isMentor !== false); setMatches(j.matches ?? []);
  })(); }, []);
  if (!matches) return <p className="p-8 text-center text-slate-500">Loading…</p>;
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <Link href="/my-umpiring" className="text-sm font-black text-slate-600 underline">← My umpiring</Link>
      <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">Mentor reports</h1>
      {!mentor ? <p className="font-bold text-slate-600">You aren&apos;t set up as a mentor. Ask your association to mark you as a mentor on the official register.</p> : matches.length === 0 ? <p className="font-bold text-slate-500">No recent matches with umpires to report on.</p> : (
        <ul className="space-y-3">
          {matches.map((m) => (
            <li key={m.fixtureId} className="rounded-2xl border border-slate-200 bg-white p-4">
              <Link href={`/my-umpiring/mentor/${encodeURIComponent(m.fixtureId)}`} className="font-black text-slate-900 underline">Round {m.round ?? "—"} · {m.scheduledStart ? new Date(m.scheduledStart).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" }) : "TBC"} · {m.venueName ?? "Venue TBC"}</Link>
              <div className="mt-2 flex flex-wrap gap-2">{m.umpires.map((u) => <span key={u.umpireId} className={`rounded-lg px-2 py-1 text-xs font-black ${u.status === "submitted" ? "bg-emerald-100 text-emerald-900" : u.status === "draft" ? "bg-sky-100 text-sky-900" : "bg-slate-100 text-slate-600"}`}>{u.name}: {u.status === "submitted" ? "handed in" : u.status === "draft" ? "draft" : "no report"}</span>)}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
