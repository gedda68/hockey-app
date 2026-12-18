"use client";

// My club's fixtures and results: every team's coming matches and recent scores, read-only.

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import type { ClubFixtureRow, ClubLadderRow } from "@/lib/clubFixtures";

const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" });
const TONE = { Won: "bg-emerald-100 text-emerald-800", Lost: "bg-red-100 text-red-800", Drawn: "bg-slate-200 text-slate-700" } as const;

export default function ClubFixturesPage() {
  const [data, setData] = useState<{ upcoming: ClubFixtureRow[]; results: ClubFixtureRow[]; ladders: { seasonCompetitionId: string; name: string; rows: ClubLadderRow[] }[] } | null>(null);
  const [error, setError] = useState("");
  const [team, setTeam] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const r = await fetch("/api/admin/club-fixtures", { credentials: "include" });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "Couldn't load");
        if (live) setData({ ladders: [], ...d });
      } catch (e) { if (live) { setError(e instanceof Error ? e.message : "Couldn't load"); setData({ upcoming: [], results: [], ladders: [] }); } }
    })();
    return () => { live = false; };
  }, []);

  const teams = data ? [...new Map([...data.upcoming, ...data.results].map((r) => [r.teamId, r.team])).entries()].sort((a, b) => a[1].localeCompare(b[1])) : [];
  const show = (rows: ClubFixtureRow[]) => rows.filter((r) => !team || r.teamId === team);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <PageHeader eyebrow="Competition" title="Club fixtures and results" subtitle="Every team's coming matches, recent scores and ladders. Read-only: the association sets the draw." />
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
      {data === null ? <div className="flex justify-center py-12"><Loader2 className="animate-spin text-slate-400" /></div> : (
        <>
          {teams.length > 1 && (
            <label className="block text-xs font-black uppercase tracking-wide text-slate-500">Team
              <select value={team} onChange={(e) => setTeam(e.target.value)} className="mt-1 block w-full max-w-xs rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold normal-case text-slate-800">
                <option value="">All teams</option>
                {teams.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          )}
          <section aria-label="Coming up" className="space-y-2">
            <h2 className="text-sm font-black uppercase text-slate-500">Coming up</h2>
            {show(data.upcoming).length === 0 ? <p className="rounded-2xl bg-slate-50 p-5 text-sm font-semibold text-slate-600">No matches scheduled in the next two months.</p> : (
              <ul className="space-y-2">
                {show(data.upcoming).map((r) => (
                  <li key={`${r.fixtureId}-${r.teamId}`} className="rounded-2xl border-2 border-slate-100 bg-white p-4">
                    <p className="font-black text-slate-800">{r.team} v {r.opponent}</p>
                    <p className="text-xs font-semibold text-slate-500">{when(r.startsAt)}{r.round ? ` · Round ${r.round}` : ""}{r.venue ? ` · ${r.venue}` : ""}{r.home ? " · Home" : " · Away"}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-label="Results" className="space-y-2">
            <h2 className="text-sm font-black uppercase text-slate-500">Results, last 30 days</h2>
            {show(data.results).length === 0 ? <p className="rounded-2xl bg-slate-50 p-5 text-sm font-semibold text-slate-600">No results recorded in the last 30 days.</p> : (
              <ul className="space-y-2">
                {show(data.results).map((r) => (
                  <li key={`${r.fixtureId}-${r.teamId}`} className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-slate-100 bg-white p-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-black text-slate-800">{r.team} {r.score?.us}–{r.score?.them} {r.opponent}</p>
                      <p className="text-xs font-semibold text-slate-500">{when(r.startsAt)}{r.round ? ` · Round ${r.round}` : ""}</p>
                    </div>
                    {r.outcome && <span className={`rounded-full px-3 py-1 text-xs font-black ${TONE[r.outcome]}`}>{r.outcome}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {data.ladders.length > 0 && (
            <section aria-label="Ladders" className="space-y-3">
              <h2 className="text-sm font-black uppercase text-slate-500">Ladders</h2>
              {data.ladders.map((l) => (
                <div key={l.seasonCompetitionId} className="overflow-x-auto rounded-2xl border-2 border-slate-100 bg-white">
                  <p className="border-b border-slate-100 px-4 py-3 font-black text-slate-800">{l.name}</p>
                  <table className="w-full text-left text-sm">
                    <caption className="sr-only">{l.name} ladder</caption>
                    <thead><tr className="text-xs font-black uppercase text-slate-500">
                      <th scope="col" className="px-4 py-2">#</th><th scope="col" className="py-2">Team</th>
                      {["P", "W", "D", "L", "GD", "Pts"].map((h) => <th key={h} scope="col" className="px-2 py-2 text-right">{h}</th>)}
                    </tr></thead>
                    <tbody>
                      {l.rows.map((r) => (
                        <tr key={`${r.pos}-${r.team}`} className={r.mine ? "bg-teal-50 font-black text-slate-900" : "text-slate-700"}>
                          <td className="px-4 py-2">{r.pos}</td>
                          <td className="py-2">{r.team}{r.mine ? <span className="ml-2 rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-black uppercase text-white">Us</span> : null}{r.level ? <span className="ml-2 text-[10px] font-semibold text-amber-700">level</span> : null}</td>
                          <td className="px-2 py-2 text-right">{r.p}</td><td className="px-2 py-2 text-right">{r.w}</td><td className="px-2 py-2 text-right">{r.d}</td><td className="px-2 py-2 text-right">{r.l}</td>
                          <td className="px-2 py-2 text-right">{r.gd}</td><td className="px-2 py-2 text-right font-black">{r.pts}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
