// Squads that have been announced (published) for this association, newest season first.

import type { Metadata } from "next";
import Link from "next/link";
import PublicPanel from "@/components/website/PublicPanel";
import { loadPublishedSquads } from "@/lib/public/repPages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Selected teams" };

export default async function SelectedTeamsPage({ searchParams }: { searchParams: Promise<{ season?: string }> }) {
  const { season: want } = await searchParams;
  const { squads, seasons } = await loadPublishedSquads();
  const season = want && seasons.includes(want) ? want : seasons[0];
  const shown = squads.filter((s) => !season || s.season === season);

  return (
    <PublicPanel kicker="Representative" title="Selected teams" intro="Squads that have been announced. Players on the train-on list are marked.">
      {seasons.length > 1 && (
        <nav aria-label="Season" className="flex flex-wrap gap-2">
          {seasons.map((s) => (
            <Link key={s} href={`?season=${encodeURIComponent(s)}`} className={`rounded-full px-4 py-1.5 text-xs font-black uppercase ${s === season ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{s}</Link>
          ))}
        </nav>
      )}
      {shown.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 p-8 text-center">
          <p className="text-sm font-bold text-slate-600">No squads have been announced yet. Check back after selections are finalised.</p>
          <Link href="/nominate" className="mt-4 inline-block rounded-full bg-yellow-400 px-5 py-2 text-xs font-black uppercase text-[var(--brand-ink,#06054e)] hover:bg-yellow-300">See open nominations</Link>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {shown.map((sq) => (
            <article key={sq.windowId} className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4">
              <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">{sq.ageGroup}</h2>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{[sq.season, sq.scopeName].filter(Boolean).join(" · ")}</p>
              <ul className="mt-3 divide-y divide-slate-100">
                {sq.members.map((m, i) => (
                  <li key={`${m.name}-${i}`} className="flex items-center gap-3 py-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white text-xs font-black text-slate-500 ring-1 ring-slate-200">
                      {m.clubLogo
                        // eslint-disable-next-line @next/next/no-img-element -- club logo URL
                        ? <img src={m.clubLogo} alt="" className="h-full w-full object-contain" />
                        : (m.club || m.name).charAt(0)}
                    </span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-slate-800">{m.memberId ? <Link href={`/competitions/people/${encodeURIComponent(m.memberId)}`} className="hover:underline focus-visible:underline">{m.name}</Link> : m.name}</span>{m.club && <span className="block truncate text-xs text-slate-500">{m.club}</span>}</span>
                    {m.shadow && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black uppercase text-amber-700">Train-on</span>}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}
    </PublicPanel>
  );
}
