import FollowButton from "@/components/follow/FollowButton";
import ShareButton from "@/components/shared/ShareButton";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Award, BarChart3, CalendarDays, LayoutGrid, ListOrdered, Printer, Trophy, type LucideIcon } from "lucide-react";
import LeagueSwitcher from "@/components/competitions/LeagueSwitcher";
import {
  getPublicLeagueById,
  listPublicLeagues,
} from "@/lib/public/publicLeagues";
import { getPublicAssociationById } from "@/lib/public/publicAssociation";
import { associationPortalHomeUrl } from "@/lib/tenant/subdomainUrls";

import { getDatabase } from "@/lib/mongodb";
import { leagueIdFor } from "@/lib/fantasy/service";
import PageBanner from "@/components/clubs/PageBanner";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ seasonCompetitionId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { seasonCompetitionId } = await params;
  const league = await getPublicLeagueById(seasonCompetitionId);
  if (!league) {
    return { title: "Competition not found" };
  }
  const title = `${league.competitionName ?? league.competitionId} ${league.season} | League hub`;
  return {
    title,
    description: `Fixtures, standings, and statistics for ${league.competitionName ?? league.competitionId} (${league.season}).`,
    openGraph: { title },
  };
}

export default async function LeagueHubPage({ params }: Props) {
  const { seasonCompetitionId } = await params;
  const league = await getPublicLeagueById(seasonCompetitionId);
  if (!league) notFound();

  const all = await listPublicLeagues();
  const switcher = all.map((l) => ({ id: l.seasonCompetitionId, season: l.season, name: l.competitionName ?? l.competitionId }));
  const assoc = await getPublicAssociationById(league.owningAssociationId);

  const tipping = await (await getDatabase()).collection("fantasy_leagues").findOne({ leagueId: leagueIdFor(seasonCompetitionId), enabled: true }, { projection: { _id: 1 } }).catch(() => null);
  const q = `seasonCompetitionId=${encodeURIComponent(seasonCompetitionId)}`;

  return (
    <div className="min-h-screen bg-gradient-to-br from-[var(--brand-frame,#06054e)] via-slate-900 to-slate-800 px-4 pb-20 pt-8 md:px-8 lg:px-12">
      <div className="mx-auto max-w-6xl">
        <PageBanner
          kicker={`Season ${league.season}`}
          title={league.competitionName ?? league.competitionId}
          subtitle={assoc ? <Link href={associationPortalHomeUrl({ code: assoc.code })} className="underline decoration-white/40 underline-offset-4 hover:text-white">{assoc.name}</Link> : undefined}
          back={{ href: "/competitions/leagues", label: "All leagues" }}
        />

        <div className="mt-4 flex flex-wrap gap-2"><ShareButton title={`${league.competitionName ?? league.competitionId} ${league.season}`} text="Draw, ladder and results" /><FollowButton kind="competition" targetId={seasonCompetitionId} label="This competition" /></div>

        <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <div className="w-full sm:w-96">
            <LeagueSwitcher leagues={switcher} currentId={seasonCompetitionId} />
          </div>
        </div>

        <div className="mt-8 grid gap-6">
          <div className="grid gap-3">
            <HubCard href={`/competitions/matches?${q}`} icon={CalendarDays} title="Matches" subtitle="Next round, fixtures, results" />
            <HubCard href={`/competitions/standings?${q}`} icon={ListOrdered} title="Standings" subtitle="Ladder & tie-breakers" />
            <HubCard
              href={`/competitions/statistics?${q}`}
              icon={BarChart3} title="Statistics"
              subtitle="Leaders & team totals"
            />
            <HubCard href={`/competitions/awards?${q}`} icon={Award} title="Awards" subtitle="Player of the match & season honours" />
            <HubCard href={`/competitions/print/${encodeURIComponent(seasonCompetitionId)}`} icon={Printer} title="Print draw and ladder" subtitle="A paper copy, or save as PDF" />
            {tipping && <HubCard href={`/league/${encodeURIComponent(leagueIdFor(seasonCompetitionId))}`} icon={Trophy} title="Fantasy league" subtitle="Tip the winners, climb the board. Free to play" />}
            <HubCard href="/competitions" icon={LayoutGrid} title="Match Centre" subtitle="All competition tools" />
          </div>

        </div>
      </div>
    </div>
  );
}

function HubCard({ href, title, subtitle, icon: Icon }: { href: string; title: string; subtitle: string; icon: LucideIcon }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-4 rounded-2xl border border-white/10 bg-[var(--brand-frame,#06054e)]/90 px-5 py-4 shadow-lg transition-transform active:scale-[0.99] sm:hover:border-yellow-400/30"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-yellow-200/10 text-yellow-200">
        <Icon className="h-6 w-6" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-bold text-white">{title}</h2>
        <p className="mt-1 text-xs text-white/55">{subtitle}</p>
      </div>
      <span className="shrink-0 text-[10px] font-black uppercase tracking-widest text-yellow-200">Open →</span>
    </Link>
  );
}
