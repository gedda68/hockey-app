"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import BackLink from "@/components/ui/BackLink";
import { DarkPanel, StatTiles, dpHead, dpLink, dpRow } from "@/components/website/DarkPanel";
import BioSummary, { Avatar } from "@/components/website/BioSummary";
import type { PersonPageData } from "@/lib/people/personPage";

const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Brisbane" }) : "Date to be confirmed");

// Same pills as the match centre's tabs.
function Pill({ active, children, onClick }: { active: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" role="tab" aria-selected={active} onClick={onClick} className={`rounded-full px-4 py-2 text-[11px] font-black uppercase tracking-widest transition-colors ${active ? "border border-yellow-400/30 bg-yellow-400/20 text-yellow-100" : "border border-white/10 bg-white/5 text-white/70 hover:border-white/20 hover:text-white"}`}>
      {children}
    </button>
  );
}

export default function PersonPageClient({ memberId, scopeQuery, backHref }: { memberId: string; scopeQuery: string; backHref: string }) {
  const [data, setData] = useState<PersonPageData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [roleKey, setRoleKey] = useState<string | null>(null);
  const [year, setYear] = useState("all");

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/public/person/${encodeURIComponent(memberId)}${scopeQuery}`, { signal: ctrl.signal })
      .then(async (r) => (r.ok ? ((await r.json()) as { profile: PersonPageData }).profile : null))
      .then((p) => { setData(p); setState(p ? "ready" : "missing"); if (p?.years[0]) setYear(p.years[0]); })
      .catch((e) => { if ((e as { name?: string })?.name !== "AbortError") setState("missing"); });
    return () => ctrl.abort();
  }, [memberId, scopeQuery]);

  const role = useMemo(() => data?.roles.find((r) => r.key === roleKey) ?? data?.roles[0] ?? null, [data, roleKey]);
  const matches = useMemo(() => (role ? role.matches.filter((m) => year === "all" || m.season === year) : []), [role, year]);
  const seasons = useMemo(() => (role ? role.seasons.filter((s) => year === "all" || s.season === year) : []), [role, year]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-[var(--brand-frame,#06054e)] via-slate-900 to-slate-800 px-4 py-10 md:px-8">
      <div className="mx-auto max-w-5xl">
        <BackLink tone="onDark" href={backHref}>Back to results</BackLink>

        {state === "loading" && <p className="mt-8 text-sm text-white/60">Loading…</p>}
        {state === "missing" && <p className="mt-8 rounded-2xl border border-white/10 bg-black/20 p-6 text-white/80">There is no public information to show for this person.</p>}

        {data && (
          <>
            <header className="mt-6 flex items-center gap-5 text-white">
              <Avatar name={data.name} photo={data.photo} className="h-20 w-20 text-2xl ring-4 ring-white/30" />
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.3em] text-yellow-200">{[...data.roles.map((r) => r.label), ...(data.rep.length ? ["Representative"] : [])].filter((v, i, a) => a.indexOf(v) === i).join(" · ")}</p>
                <h1 className="mt-1 text-3xl font-black md:text-4xl">{data.name}</h1>
              </div>
            </header>

            <BioSummary data={data} />

            {role && (<>

            <div className="mt-6 flex flex-wrap items-center gap-2" role="tablist" aria-label="Roles">
              {data.roles.map((r) => <Pill key={r.key} active={r.key === role.key} onClick={() => setRoleKey(r.key)}>{r.label} <span className="ml-1 text-white/50">{r.matches.filter((m) => year === "all" || m.season === year).length}</span></Pill>)}
              {data.years.length > 1 && (
                <label className="ml-auto flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-white/60">Season
                  <select value={year} onChange={(e) => setYear(e.target.value)} className="rounded-full border border-white/20 bg-slate-900 px-3 py-1.5 text-xs font-bold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300">
                    <option value="all">All seasons</option>
                    {data.years.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </label>
              )}
            </div>

            <StatTiles items={[[role.key === "player" ? "Games played" : `${role.label} games`, matches.length], ["Competitions", seasons.length]]} />

            <DarkPanel title="Competitions">
              {seasons.length === 0 ? <p className="px-4 py-8 text-center text-sm text-white/60">Nothing recorded for this season.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-base">
                    <thead><tr><th scope="col" className={`${dpHead} text-left`}>Season</th><th scope="col" className={`${dpHead} text-left`}>Competition</th><th scope="col" className={`${dpHead} text-left`}>Team</th><th scope="col" className={`${dpHead} text-center`}>Matches</th></tr></thead>
                    <tbody>
                      {seasons.map((s) => (
                        <tr key={`${s.season}|${s.competition}|${s.team}`} className={dpRow}>
                          <td className="px-4 py-2 font-semibold tabular-nums">{s.season}</td>
                          <td className="px-4 py-2 font-bold">{s.competition}</td>
                          <td className="px-4 py-2 text-white/70">{s.team ?? "—"}</td>
                          <td className="px-4 py-2 text-center font-black tabular-nums">{s.matches}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </DarkPanel>

            <DarkPanel title="Matches">
              {matches.length === 0 ? <p className="px-4 py-8 text-center text-sm text-white/60">No published matches.</p> : (
                <ul>
                  {matches.map((m, i) => (
                    <li key={`${m.fixtureId}-${i}`} className={i ? dpRow : ""}>
                      <Link href={`/competitions/matches/${encodeURIComponent(m.fixtureId)}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 focus-visible:bg-white/10 focus-visible:outline-none">
                        <span className="min-w-0">
                          <span className={`block truncate ${dpLink}`}>{m.title}</span>
                          <span className="block text-sm text-white/60">{day(m.date)} · {m.competition}{m.round != null ? ` · Round ${m.round}` : ""}{m.detail ? ` · ${m.detail}` : ""}</span>
                        </span>
                        <span className="text-xl font-black tabular-nums">{m.score ?? ""}<span aria-hidden className="ml-2 text-white/40">›</span></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </DarkPanel>

            {role.key === "player" && data.hasPlayerPage && (
              <p className="mt-6"><Link href={`/competitions/players/${encodeURIComponent(data.memberId)}`} className="inline-block rounded-full border border-white/20 bg-white/10 px-4 py-2 text-[11px] font-black uppercase tracking-widest text-white hover:bg-white/20">Full player statistics</Link></p>
            )}
            </>)}
            <p className="mt-6 text-xs text-white/50">Only public information is shown: name, roles and published match results.</p>
          </>
        )}
      </div>
    </div>
  );
}
