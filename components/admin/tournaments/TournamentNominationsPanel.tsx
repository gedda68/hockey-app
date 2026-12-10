// Which participating associations have nominated their teams, and which teams still need players named.
"use client";

import { useEffect, useState } from "react";

interface Row { associationId: string; name: string; required: number; nominated: number; short: number; teamsShort: { entryId: string; teamName: string; players: number; needed: number }[] }
interface Status { playersDueBy: string; playersOverdue: boolean; playersRequired: number; social: boolean; rows: Row[] }

export default function TournamentNominationsPanel({ tournamentId }: { tournamentId: string }) {
  const [s, setS] = useState<Status | null>(null);
  useEffect(() => {
    fetch(`/api/admin/tournaments/${encodeURIComponent(tournamentId)}/nominations`, { credentials: "include" }).then((r) => (r.ok ? r.json() : null)).then(setS).catch(() => setS(null));
  }, [tournamentId]);
  if (!s || !s.rows.length) return null;
  return (
    <section className="space-y-3 rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
      <h2 className="text-sm font-black text-slate-800">Team nominations</h2>
      <p className="text-xs font-semibold text-slate-500">Every association nominates its teams. A full squad of {s.playersRequired} is needed to take the field. Players are due by {s.playersDueBy}{s.playersOverdue ? " (now due)" : ""}; after that, changes need a reason.</p>
      {s.rows.map((r) => (
        <div key={r.associationId} className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3 text-xs font-semibold text-slate-700">
          <span className="min-w-40 flex-1 font-black">{r.name}</span>
          <span>{r.nominated} of {r.required} teams</span>
          <span className={r.short === 0 ? "font-black text-teal-700" : "font-black text-amber-700"}>{r.short === 0 ? "Nominated" : `${r.short} to go`}</span>
          {r.teamsShort.length > 0 && <span className={s.playersOverdue ? "font-black text-red-700" : "text-slate-500"}>Short: {r.teamsShort.map((t) => `${t.teamName} (${t.players}/${s.playersRequired})`).join(", ")}</span>}
        </div>
      ))}
    </section>
  );
}
