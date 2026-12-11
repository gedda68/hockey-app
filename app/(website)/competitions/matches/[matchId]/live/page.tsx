import { notFound } from "next/navigation";
import LiveMatchClient from "@/components/matches/LiveMatchClient";
import { getPublicMatchCentreById } from "@/lib/data/matches";
import { buildLiveFeed } from "@/lib/public/liveFeed";
import { getPublicTenantForServerPage } from "@/lib/tenant/serverTenant";

export const dynamic = "force-dynamic";

export default async function LiveMatchPage({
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
  const colors = {
    home: centre.teamColorById[centre.match.homeTeamId ?? ""]?.primary ?? null,
    away: centre.teamColorById[centre.match.awayTeamId ?? ""]?.primary ?? null,
  };
  return <LiveMatchClient fixtureId={matchId} initial={buildLiveFeed(centre)} colors={colors} />;
}
