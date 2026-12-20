import type { Metadata } from "next";
import { notFound } from "next/navigation";
import JsonLd from "@/components/seo/JsonLd";
import { breadcrumbLd, sportsEventLd } from "@/lib/seo/structuredData";
import { canonicalFromPath } from "@/lib/seo/absolutizeMediaUrl";
import { requestMetadataBase } from "@/lib/tenant/requestMetadataBase";
import PublicMatchCentreClient from "@/components/matches/PublicMatchCentreClient";
import { getPublicMatchCentreById, getSeasonCompetitionOptions } from "@/lib/data/matches";
import { getDivisionMatchList } from "@/lib/data/divisionMatchList";
import { buildCompetitionPicker } from "@/lib/competitions/competitionPickerOptions";
import MatchQuickLinks from "@/components/matches/MatchQuickLinks";
import { getPublicTenantForServerPage } from "@/lib/tenant/serverTenant";

export const dynamic = "force-dynamic";

type MatchProps = { params: Promise<{ matchId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: MatchProps): Promise<Metadata> {
  const { matchId } = await params;
  const tenant = await getPublicTenantForServerPage(await searchParams);
  const centre = await getPublicMatchCentreById(matchId, tenant).catch(() => null);
  if (!centre) return { title: "Match" };
  const m = centre.match;
  const title = `${m.homeTeam} v ${m.awayTeam}`;
  const when = m.dateTime ? new Date(m.dateTime).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }) : "";
  const done = typeof m.homeScore === "number" && typeof m.awayScore === "number";
  const description = [`${title}${m.division ? `, ${m.division}` : ""}`, when, centre.venue.name, done ? `Final score ${m.homeScore}-${m.awayScore}` : ""].filter(Boolean).join(" · ");
  const canonical = canonicalFromPath(`/competitions/matches/${encodeURIComponent(matchId)}`, await requestMetadataBase());
  return { title, description, alternates: { canonical }, openGraph: { title, description, url: canonical } };
}

export default async function MatchCentrePage({
  params,
  searchParams,
}: {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { matchId } = await params;
  const sp = await searchParams;
  const tenant = await getPublicTenantForServerPage(sp);
  const centre = await getPublicMatchCentreById(matchId, tenant);
  if (!centre) notFound();
  const base = await requestMetadataBase();
  const url = canonicalFromPath(`/competitions/matches/${encodeURIComponent(matchId)}`, base);
  const ld = [
    sportsEventLd({ name: `${centre.match.homeTeam} v ${centre.match.awayTeam}`, startDate: centre.match.dateTime, url, homeTeam: centre.match.homeTeam, awayTeam: centre.match.awayTeam, status: centre.match.status, venueName: centre.venue.name, address: centre.venue.addressLine }),
    breadcrumbLd([{ name: "Matches", url: canonicalFromPath("/competitions/matches", base) }, { name: `${centre.match.homeTeam} v ${centre.match.awayTeam}`, url }]),
  ];

  // On a club's own site the match page is just the match: no ladder or quick links, and back goes to the club's fixtures.
  if (tenant?.kind === "club") {
    return (<><JsonLd data={ld} /><PublicMatchCentreClient initialCentre={centre} fixtureId={matchId} backHref="/competitions/matches" backLabel="Back to fixtures" /></>);
  }

  const scId = centre.match.seasonCompetitionId ?? "";
  const [options, divisionMatches] = await Promise.all([
    getSeasonCompetitionOptions().catch(() => []),
    scId ? getDivisionMatchList(scId).catch(() => []) : Promise.resolve([]),
  ]);
  const seasons = buildCompetitionPicker(options.map((o) => ({ ...o, href: "" })));

  return (
    <>
    <JsonLd data={ld} />
    <PublicMatchCentreClient
      initialCentre={centre}
      fixtureId={matchId}
      sidebar={
        seasons.length > 0 && scId ? (
          <MatchQuickLinks
            key={`quick-links-${scId}`}
            seasons={seasons}
            currentFixtureId={centre.match.matchId || matchId}
            currentSeasonCompetitionId={scId}
            initialMatches={divisionMatches}
          />
        ) : null
      }
    />
    </>
  );
}
