import { notFound } from "next/navigation";
import StreamOverlayClient from "@/components/matches/StreamOverlayClient";
import { getPublicMatchCentreById } from "@/lib/data/matches";
import { buildLiveFeed } from "@/lib/public/liveFeed";
import { parseOverlayOptions } from "@/lib/public/overlayOptions";
import { getPublicTenantForServerPage } from "@/lib/tenant/serverTenant";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** A bare scoreboard for live streams: add it to OBS (or similar) as a browser source. Transparent background. */
export default async function StreamOverlayPage({
  params,
  searchParams,
}: {
  params: Promise<{ fixtureId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { fixtureId } = await params;
  const sp = await searchParams;
  const tenant = await getPublicTenantForServerPage(sp);
  const centre = await getPublicMatchCentreById(fixtureId, tenant);
  if (!centre) notFound();
  const colors = {
    home: centre.teamColorById[centre.match.homeTeamId ?? ""]?.primary ?? "#1e293b",
    away: centre.teamColorById[centre.match.awayTeamId ?? ""]?.primary ?? "#475569",
  };
  return <StreamOverlayClient fixtureId={fixtureId} initial={buildLiveFeed(centre)} colors={colors} options={parseOverlayOptions(sp)} />;
}
