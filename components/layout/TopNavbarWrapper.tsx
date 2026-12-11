// components/layout/TopNavbarWrapper.tsx
// Server component: tenant-scoped clubs drawer + ticker when on an association host.

import { headers } from "next/headers";
import clientPromise, { isMongoConnectionError } from "@/lib/mongodb";
import TopNavbar from "./TopNavbar";
import { clubPortalHomeUrl } from "@/lib/tenant/subdomainUrls";
import { getCompletedMatches } from "@/lib/data/matches";
import { buildTickerLines, type TickerLine } from "@/lib/competitions/tickerLines";
import {
  resolvePortalSlugForRequest,
  resolveTenantByPortalSlug,
} from "@/lib/tenant/portalHost";
import type { PublicTenantPayload } from "@/lib/tenant/portalHost";
import { loadMorePages } from "@/lib/public/clubSiteContent";
import type { MorePage } from "@/lib/public/clubSiteMenu";
import { listPublicClubsByAssociation } from "@/lib/public/publicClubs";

function mapClubForNav(club: {
  name?: string;
  title?: string;
  slug?: string;
  shortName?: string;
  abbreviation?: string;
  portalSlug?: string;
  icon?: string;
  iconSrc?: string;
  logo?: string;
  colors?: { primary?: string };
}) {
  return {
    name: String(club.name || club.title || "Unknown Club"),
    slug: String(club.slug || ""),
    portalHomeUrl: clubPortalHomeUrl({
      shortName: club.shortName,
      abbreviation: club.abbreviation,
      portalSlug: club.portalSlug,
      slug: String(club.slug || ""),
    }),
    icon: club.icon,
    iconSrc: club.iconSrc,
    logo: club.logo,
    shortName: club.shortName || club.abbreviation,
    colors: {
      primary: club.colors?.primary || "#06054e",
    },
  };
}

export default async function TopNavbarWrapper() {
  const headersList = await headers();
  const host =
    headersList.get("x-forwarded-host") ?? headersList.get("host") ?? "";
  const slug = resolvePortalSlugForRequest(host, null);

  let clubs: ReturnType<typeof mapClubForNav>[] = [];
  let serverTenant: PublicTenantPayload | null = null;
  let tickerLines: TickerLine[] = [];
  let morePages: MorePage[] = [];

  try {
    const client = await clientPromise;
    const db = client.db();
    const tenant =
      slug && slug.length > 0
        ? await resolveTenantByPortalSlug(db, slug)
        : null;

    serverTenant = tenant;
    if (tenant?.kind === "association") {
      morePages = await loadMorePages(tenant.id);
      const rows = await listPublicClubsByAssociation(tenant.id, { limit: 200 });
      clubs = rows.map((c) =>
        mapClubForNav({
          name: c.name,
          slug: c.slug,
          shortName: c.shortName,
          logo: c.logo,
          iconSrc: c.logo,
          colors: c.colors,
        }),
      );
    }

    // Only the main site falls back to every club; an association portal never shows another association's clubs.
    if (clubs.length === 0 && tenant?.kind !== "association") {
      const raw = await db.collection("clubs").find({ active: true }).toArray();
      clubs = raw.map((club) =>
        mapClubForNav(club as Parameters<typeof mapClubForNav>[0]),
      );
      clubs.sort((a, b) => a.name.localeCompare(b.name));
    }

    const matchOpts =
      tenant?.kind === "association"
        ? { owningAssociationId: tenant.id }
        : undefined;
    tickerLines = buildTickerLines(await getCompletedMatches(matchOpts), 24);
  } catch (error) {
    const tag = isMongoConnectionError(error)
      ? "[TopNavbarWrapper] MongoDB unavailable; rendering minimal navbar."
      : "[TopNavbarWrapper] Unexpected data error; rendering minimal navbar.";
    console.error(tag, error instanceof Error ? error.message : error);
  }

  return <TopNavbar clubs={clubs} tickerLines={tickerLines} serverTenant={serverTenant} morePages={morePages} />;
}
