// lib/public/clubSiteContent.ts
// Server loaders for the club's editable site content (header image, menu names, custom pages, built-in page text).

import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";
import {
  cleanLabel, cleanPlacement, cleanGroup, morePagesOf, normalizeSiteConfig, resolveNav,
  cleanHeading, cleanMainLabel, cleanSections, type CustomPageLink, type EditableBuiltin, type PageSection,
} from "@/lib/public/clubSiteMenu";

export * from "@/lib/public/clubSiteMenu";

export async function loadCustomPageLinks(clubId: string): Promise<CustomPageLink[]> {
  try {
    const db = (await clientPromise).db(dbName());
    const rows = await db.collection("club_site_pages").find({ clubId, kind: "custom", published: true }, { projection: { slug: 1, menuLabel: 1, title: 1, order: 1, placement: 1, group: 1 } }).limit(200).toArray();
    return rows.map((r) => ({ slug: String(r.slug), menuLabel: cleanLabel(r.menuLabel, String(r.title ?? "Page")), order: Number(r.order ?? 0), placement: cleanPlacement(r.placement), group: cleanGroup(r.group) }));
  } catch {
    return [];
  }
}

/** Header image, menu names and custom-page menu items for a club document (public data only). */
export async function loadClubNav(club: Record<string, unknown> | null | undefined, routeSlug: string) {
  const config = normalizeSiteConfig(club?.site);
  const clubId = String(club?.id ?? "");
  const custom = clubId ? await loadCustomPageLinks(clubId) : [];
  return { headerImageUrl: config.headerImageUrl, nav: resolveNav(config, custom, routeSlug, clubId) };
}

/** Published, sanitised content of a built-in page ("" when the club hasn't written any). */
export async function loadBuiltinPageHtml(clubId: string, key: EditableBuiltin): Promise<string> {
  try {
    const db = (await clientPromise).db(dbName());
    const row = await db.collection("club_site_pages").findOne({ clubId, kind: "builtin", key, published: true }, { projection: { html: 1 } });
    return sanitizeSiteHtml(String(row?.html ?? ""));
  } catch {
    return "";
  }
}

/** The page's own text plus its extra button-sections, all sanitised. */
export async function loadBuiltinPage(clubId: string, key: EditableBuiltin): Promise<{ html: string; heading: string; mainLabel: string; sections: PageSection[] }> {
  try {
    const db = (await clientPromise).db(dbName());
    const row = await db.collection("club_site_pages").findOne({ clubId, kind: "builtin", key, published: true }, { projection: { html: 1, heading: 1, mainLabel: 1, sections: 1 } });
    return { html: sanitizeSiteHtml(String(row?.html ?? "")), heading: cleanHeading(row?.heading), mainLabel: cleanMainLabel(row?.mainLabel), sections: cleanSections(row?.sections, sanitizeSiteHtml) };
  } catch {
    return { html: "", heading: "", mainLabel: "", sections: [] };
  }
}

export async function loadCustomPage(clubId: string, slug: string) {
  const db = (await clientPromise).db(dbName());
  const row = await db.collection("club_site_pages").findOne({ clubId, kind: "custom", slug, published: true });
  if (!row) return null;
  return { title: String(row.title ?? ""), html: sanitizeSiteHtml(String(row.html ?? "")), heading: cleanHeading(row.heading), mainLabel: cleanMainLabel(row.mainLabel), sections: cleanSections(row.sections, sanitizeSiteHtml), updatedAt: row.updatedAt ? new Date(row.updatedAt as string | Date).toISOString() : undefined };
}

/** The association's pages listed under the hamburger menu in the public header. */
export async function loadMorePages(associationId: string) {
  return morePagesOf(await loadCustomPageLinks(associationId), associationId);
}
