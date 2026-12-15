"use client";

import { useEffect, useState } from "react";
import { MENTOR_AREAS } from "@/lib/officiating/mentorReport";

type Rep = { fixtureId: string; umpireId: string; umpireName?: string; mentorName?: string; role?: string; round?: number | null; scheduledStart?: string | null; rating?: number | null; areas?: Record<string, { positive?: string | null; recommended?: string | null }> };
type Data = { umpires: { umpireId: string; name: string; reports: number; average: number | null }[]; reports: Rep[] };

export default function MentorReportsClient({ associationId }: { associationId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [who, setWho] = useState<string | null>(null);
  useEffect(() => { (async () => {
    const r = await fetch(`/api/admin/associations/${encodeURIComponent(associationId)}/mentor-reports`, { credentials: "include" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setErr(j.error ?? "Couldn't load the reports."); else setData(j);
  })(); }, [associationId]);
  if (err) return <p className="text-sm font-bold text-red-700">{err}</p>;
  if (!data) return <p className="text-sm text-slate-500">Loading…</p>;
  const shown = data.reports.filter((r) => !who || r.umpireId === who);
  return (
    <div className="space-y-4">
      {data.umpires.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center font-bold text-slate-500">No mentor reports handed in yet. Mark mentors on the official register.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        {data.umpires.map((u) => (
          <button key={u.umpireId} onClick={() => setWho(who === u.umpireId ? null : u.umpireId)} className={`rounded-2xl border-2 p-4 text-left ${who === u.umpireId ? "border-[var(--brand-frame,#06054e)]" : "border-slate-200"} bg-white`}>
            <p className="font-black text-slate-900">{u.name}</p>
            <p className="text-3xl font-black tabular-nums">{u.average ?? "—"}<span className="text-sm font-bold text-slate-500"> / 10 average</span></p>
            <p className="text-xs font-bold text-slate-500">{u.reports} report{u.reports === 1 ? "" : "s"}</p>
          </button>
        ))}
      </div>
      <ul className="space-y-3">
        {shown.map((r, i) => (
          <li key={`${r.fixtureId}-${r.umpireId}-${i}`} className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="font-black text-slate-900">{r.umpireName} ({r.role}) · {r.rating}/10</p>
            <p className="text-xs font-bold text-slate-500">Round {r.round ?? "—"} · {r.scheduledStart ? new Date(r.scheduledStart).toLocaleDateString("en-AU", { dateStyle: "medium" }) : ""} · mentor {r.mentorName}</p>
            <div className="mt-2 space-y-1 text-sm text-slate-700">
              {MENTOR_AREAS.map((a) => { const f = r.areas?.[a.key]; if (!f?.positive && !f?.recommended) return null; return (
                <div key={a.key}><p className="font-black">{a.label}</p>{f.positive && <p><span className="font-black text-emerald-700">Went well: </span>{f.positive}</p>}{f.recommended && <p><span className="font-black text-amber-700">Work on: </span>{f.recommended}</p>}</div>
              ); })}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
