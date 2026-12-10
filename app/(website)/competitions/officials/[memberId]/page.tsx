import Link from "next/link";
import { notFound } from "next/navigation";
import BackLink from "@/components/ui/BackLink";
import { DarkPanel, StatTiles, dpHead, dpLink, dpRow } from "@/components/website/DarkPanel";
import { getPublicOfficialProfile } from "@/lib/data/publicOfficial";

export const dynamic = "force-dynamic";

const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Brisbane" }) : "Date to be confirmed");

export default async function PublicOfficialPage({ params }: { params: Promise<{ memberId: string }> }) {
  const { memberId } = await params;
  const p = await getPublicOfficialProfile(decodeURIComponent(memberId));
  if (!p) notFound();
  const initials = p.name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div className="min-h-screen bg-gradient-to-br from-[var(--brand-frame,#06054e)] via-slate-900 to-slate-800 px-4 py-10 md:px-8">
      <div className="mx-auto max-w-5xl">
        <BackLink tone="onDark" href="/competitions/matches">Back to matches</BackLink>

        <header className="mt-6 flex items-center gap-5 text-white">
          {p.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.photoUrl} alt="" className="h-24 w-24 rounded-full object-cover ring-4 ring-white/30" />
          ) : (
            <span className="flex h-24 w-24 items-center justify-center rounded-full bg-white/15 text-3xl font-black ring-4 ring-white/30" aria-hidden>{initials}</span>
          )}
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.3em] text-yellow-200">Match official</p>
            <h1 className="mt-1 text-3xl font-black md:text-4xl">{p.name}</h1>
          </div>
        </header>

        <StatTiles items={[["Matches", p.totals.matches], ["Competitions", p.totals.competitions]]} />

        <DarkPanel title="Competitions">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-base">
              <thead><tr><th scope="col" className={`${dpHead} text-left`}>Season</th><th scope="col" className={`${dpHead} text-left`}>Competition</th><th scope="col" className={`${dpHead} text-left`}>Role</th><th scope="col" className={`${dpHead} text-center`}>Matches</th></tr></thead>
              <tbody>
                {p.seasons.map((s) => (
                  <tr key={s.seasonCompetitionId} className={dpRow}>
                    <td className="px-4 py-2 font-semibold tabular-nums">{s.season}</td>
                    <td className="px-4 py-2"><Link href={`/competitions/standings?seasonCompetitionId=${encodeURIComponent(s.seasonCompetitionId)}`} className={dpLink}>{s.competitionName}</Link></td>
                    <td className="px-4 py-2 text-white/70">{s.roles.join(", ")}</td>
                    <td className="px-4 py-2 text-center font-black tabular-nums">{s.matches}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DarkPanel>

        <DarkPanel title="Recent matches">
          <ul>
            {p.recentMatches.map((m, i) => (
              <li key={`${m.fixtureId}-${i}`} className={i ? dpRow : ""}>
                <Link href={`/competitions/matches/${encodeURIComponent(m.fixtureId)}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 focus-visible:bg-white/10 focus-visible:outline-none">
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{m.home} v {m.away}</span>
                    <span className="block text-sm text-white/60">{day(m.dateTime)} · {m.competitionName}{m.round != null ? ` · Round ${m.round}` : ""} · {m.role}</span>
                  </span>
                  <span className="text-xl font-black tabular-nums">{m.homeScore ?? "-"}:{m.awayScore ?? "-"} <span aria-hidden className="ml-1 text-white/40">›</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </DarkPanel>
      </div>
    </div>
  );
}
