// lib/public/associationSite.ts
// Public data for an association's editable website: header picture, menu names, added pages and links, sponsors.
// An association that has changed nothing gets `customized: false` and its hub looks exactly as before.

import { applySchedule, todayUtc } from "@/lib/sponsors/schedule";
import { isRestrictedCategory } from "@/lib/tenant/tenantPartners";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { loadCustomPageLinks } from "@/lib/public/clubSiteContent";
import { normalizeSiteConfig, resolveAssocNav, type NavItem } from "@/lib/public/clubSiteMenu";

export type AssociationSite = {
  customized: boolean;
  headerImageUrl?: string;
  nav: NavItem[];
  sponsors: { name: string; url?: string; logoUrl?: string }[];
};

export async function loadAssociationSite(associationId: string): Promise<AssociationSite> {
  const empty: AssociationSite = { customized: false, nav: [], sponsors: [] };
  try {
    const db = (await clientPromise).db(dbName());
    const doc = await db.collection("associations").findOne({ associationId }, { projection: { site: 1, publicPartners: 1, partnerSchedule: 1 } });
    if (!doc) return empty;
    const config = normalizeSiteConfig(doc.site, "association");
    const custom = await loadCustomPageLinks(associationId);
    const sponsors = applySchedule((Array.isArray(doc.publicPartners) ? doc.publicPartners : []) as { name: string; url?: string }[], doc.partnerSchedule, "site", todayUtc())
      .filter((p: Record<string, unknown>) => !isRestrictedCategory(p.category)) // age-restricted sponsors are never on a public page
      .map((p: Record<string, unknown>) => ({ name: String(p.name ?? ""), url: p.url ? String(p.url) : undefined, logoUrl: p.logoUrl ? String(p.logoUrl) : undefined }))
      .filter((p: { name: string }) => p.name);
    const customized = Boolean(config.headerImageUrl) || Object.keys(config.menu).length > 0 || (config.links?.length ?? 0) > 0 || custom.length > 0 || sponsors.length > 0;
    return { customized, headerImageUrl: config.headerImageUrl, nav: resolveAssocNav(config, custom, associationId), sponsors };
  } catch {
    return empty;
  }
}
