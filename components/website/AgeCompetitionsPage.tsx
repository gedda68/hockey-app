// Junior or Masters competitions for the association whose site this is, newest season first.

import Link from "next/link";
import PublicPanel from "@/components/website/PublicPanel";
import { listPublicLeaguesByAge, type AgeCategory } from "@/lib/public/ageCompetitions";
import { loadPublicTenantFromIncomingHost } from "@/lib/tenant/serverTenant";

const COPY: Record<Exclude<AgeCategory, "senior">, { title: string; intro: string; none: string }> = {
  junior: { title: "Junior competitions", intro: "Under-age competitions, with fixtures, results and ladders.", none: "No junior competitions are published yet." },
  masters: { title: "Masters competitions", intro: "Masters and veterans competitions, with fixtures, results and ladders.", none: "No masters competitions are published yet." },
};

export default async function AgeCompetitionsPage({ category }: { category: Exclude<AgeCategory, "senior"> }) {
  const [rows, tenant] = await Promise.all([listPublicLeaguesByAge(category), loadPublicTenantFromIncomingHost()]);
  const copy = COPY[category];
  const bySeason = new Map<string, typeof rows>();
  for (const r of rows) bySeason.set(r.season, [...(bySeason.get(r.season) ?? []), r]);
  const seasons = [...bySeason.keys()].sort().reverse();
  return (
    <PublicPanel kicker={tenant?.displayName ?? "Competitions"} title={copy.title} intro={copy.intro}>
      {seasons.length === 0 ? (
        <p className="rounded-2xl bg-slate-50 px-4 py-10 text-center text-sm font-bold text-slate-500">{copy.none}</p>
      ) : seasons.map((season) => (
        <section key={season}>
          <h2 className="mb-2 text-xs font-black uppercase tracking-widest text-slate-500">{season}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {bySeason.get(season)!.sort((a, b) => (a.competitionName ?? "").localeCompare(b.competitionName ?? "", undefined, { numeric: true })).map((l) => (
              <li key={l.seasonCompetitionId} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                <p className="font-black text-[var(--brand-ink,#06054e)]">{l.competitionName ?? l.competitionId}</p>
                <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-black uppercase tracking-wide">
                  <Link href={`/competitions/matches?seasonCompetitionId=${encodeURIComponent(l.seasonCompetitionId)}`} className="rounded-full bg-[var(--brand-accent,#facc15)] px-3 py-1 text-[var(--brand-on-accent,#06054e)] hover:brightness-110">Fixtures</Link>
                  <Link href={`/competitions/standings?seasonCompetitionId=${encodeURIComponent(l.seasonCompetitionId)}`} className="rounded-full bg-white px-3 py-1 text-[var(--brand-ink,#06054e)] ring-1 ring-slate-200 hover:bg-slate-100">Ladder</Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </PublicPanel>
  );
}
