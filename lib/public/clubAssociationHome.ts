// Where a club banner's home icon goes: the main page of the association the club reports to.

import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { getCompletedMatches } from "@/lib/data/matches";
import { buildTickerLines, type TickerLine } from "@/lib/competitions/tickerLines";
import { associationPortalHomeUrl, buildApexSiteOrigin } from "@/lib/tenant/subdomainUrls";

export type ClubHomeLink = { url: string; label: string };

export async function resolveClubAssociationHome(
  club: Record<string, unknown> | null | undefined,
): Promise<ClubHomeLink> {
  const fallback: ClubHomeLink = { url: buildApexSiteOrigin(), label: "Main site" };
  const assocId = String(club?.associationId ?? club?.parentAssociationId ?? "").trim();
  if (!assocId) return fallback;
  try {
    const db = (await clientPromise).db(dbName());
    const a = await db.collection("associations").findOne(
      { associationId: assocId },
      { projection: { name: 1, code: 1, portalSlug: 1 } },
    );
    if (!a || (!a.code && !a.portalSlug)) return fallback;
    return {
      url: associationPortalHomeUrl({
        code: a.code != null ? String(a.code) : null,
        portalSlug: a.portalSlug != null ? String(a.portalSlug) : null,
      }),
      label: a.name ? String(a.name) : "Association home",
    };
  } catch {
    return fallback;
  }
}

/** Home link plus the live results ticker (the association's latest results) for the club banner. */
export async function loadClubBannerData(
  club: Record<string, unknown> | null | undefined,
): Promise<{ home: ClubHomeLink; tickerLines: TickerLine[] }> {
  const assocId = String(club?.associationId ?? club?.parentAssociationId ?? "").trim();
  const [home, tickerLines] = await Promise.all([
    resolveClubAssociationHome(club),
    (async () => {
      try {
        const rows = await getCompletedMatches(assocId ? { owningAssociationId: assocId } : undefined);
        return buildTickerLines(rows, 24);
      } catch {
        return [] as TickerLine[];
      }
    })(),
  ]);
  return { home, tickerLines };
}
