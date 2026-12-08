// lib/public/portalFrame.ts
// Everything the association portal's persistent frame shows on every page: next games, ladder choices, news, events,
// open nominations and clubs. Public data only. Each part loads on its own so one failing never blanks the frame.

import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { getUpcomingMatches } from "@/lib/data/matches";
import { getPublicNewsItems } from "@/lib/data/publicNews";
import { associationEventConditions, associationChain } from "@/lib/events/visibility";
import { queryEvents, type SiteEvent, type SiteNomination } from "@/lib/public/clubSite";
import { listPublicClubsByAssociation } from "@/lib/public/publicClubs";
import { listPublicLeagues } from "@/lib/public/publicLeagues";
import { associationPortalPageUrl } from "@/lib/tenant/subdomainUrls";
import type { PublicTenantPayload } from "@/lib/tenant/portalHost";
import type { UpcomingLite } from "@/components/website/home/HomeDivisionExplorer";

export type PortalNews = { id: string; title: string; date?: string };
export type PortalClub = { slug: string; name: string; shortName?: string; logo?: string };
export type RelatedAssociation = { id: string; name: string; logo?: string; href: string };
export type RelatedAssociations = { above: RelatedAssociation[]; alongside: RelatedAssociation[] };

export type PortalFrameData = {
  related: RelatedAssociations;
  games: UpcomingLite[];
  /** Divisions the ladder can show */
  ladders: { id: string; label: string }[];
  news: PortalNews[];
  events: SiteEvent[];
  nominations: SiteNomination[];
  clubs: PortalClub[];
};

async function part<T>(fallback: T, fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) { console.error("[portalFrame]", e instanceof Error ? e.message : e); return fallback; }
}

/** The associations above this one (nearest first) and the others under the same parent, each linking to its own portal. */
export async function loadRelatedAssociations(associationId: string): Promise<RelatedAssociations> {
  const db = (await clientPromise).db(dbName());
  const chain = await associationChain(db, associationId);
  const parentId = chain[1];
  const active = { active: { $ne: false }, status: { $nin: ["inactive", "archived"] } };
  const proj = { associationId: 1, name: 1, fullName: 1, code: 1, portalSlug: 1, branding: 1 };
  const aboveIds = chain.slice(1);
  const [aboveDocs, siblingDocs] = await Promise.all([
    aboveIds.length ? db.collection("associations").find({ associationId: { $in: aboveIds }, ...active }, { projection: proj }).toArray() : Promise.resolve([]),
    parentId ? db.collection("associations").find({ parentAssociationId: parentId, associationId: { $ne: associationId }, ...active }, { projection: proj }).sort({ name: 1 }).toArray() : Promise.resolve([]),
  ]);
  const toRel = (d: Record<string, unknown>): RelatedAssociation => ({
    id: String(d.associationId), name: String(d.name || d.fullName || d.associationId),
    logo: (d.branding as { logoUrl?: string } | undefined)?.logoUrl || undefined,
    href: associationPortalPageUrl({ code: d.code as string | undefined, portalSlug: d.portalSlug as string | undefined }, "/"),
  });
  const order = new Map(aboveIds.map((id, i) => [id, i]));
  return {
    above: aboveDocs.sort((a, b) => (order.get(String(a.associationId)) ?? 0) - (order.get(String(b.associationId)) ?? 0)).map(toRel),
    alongside: siblingDocs.map(toRel),
  };
}

export async function loadPortalFrameData(tenant: PublicTenantPayload): Promise<PortalFrameData> {
  const id = tenant.id;
  const [related, games, ladders, news, events, nominations, clubs] = await Promise.all([
    part<RelatedAssociations>({ above: [], alongside: [] }, () => loadRelatedAssociations(id)),
    part<UpcomingLite[]>([], async () =>
      (await getUpcomingMatches({ owningAssociationId: id })).map((m) => ({
        matchId: m.matchId, division: m.division, dateTime: m.dateTime, venue: m.venue,
        homeTeam: { name: m.homeTeam.name, icon: m.homeTeam.icon }, awayTeam: { name: m.awayTeam.name, icon: m.awayTeam.icon },
      }))),
    part<PortalFrameData["ladders"]>([], async () => {
      const rows = await listPublicLeagues({ owningAssociationId: id });
      const latest = rows.map((r) => r.season).sort().pop();
      const seen = new Set<string>();
      return rows
        .filter((r) => r.season === latest)
        .map((r) => ({ id: r.seasonCompetitionId, label: r.competitionName || r.seasonCompetitionId }))
        .filter((r) => (seen.has(r.label) ? false : (seen.add(r.label), true)))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    }),
    part<PortalNews[]>([], async () =>
      (await getPublicNewsItems(8, tenant)).map((n) => ({ id: n.id, title: n.title, date: n.publishDate?.toISOString() }))),
    part<SiteEvent[]>([], async () => {
      const db = (await clientPromise).db(dbName());
      const chain = await associationChain(db, id);
      return queryEvents(db, associationEventConditions(id, chain.filter((c) => c !== id)), new Date(), 8);
    }),
    part<SiteNomination[]>([], async () => {
      const db = (await clientPromise).db(dbName());
      const today = new Date().toISOString().split("T")[0];
      const scopeIds = await associationChain(db, id);
      const rows = await db.collection("nomination_windows")
        .find({ status: "open", openDate: { $lte: today }, closeDate: { $gte: today }, scopeId: { $in: scopeIds.length ? scopeIds : [id] } })
        .sort({ closeDate: 1 }).limit(8).toArray();
      return rows.map((w): SiteNomination => ({ id: String(w.windowId ?? w._id), title: String(w.title ?? "Nominations open"), closeDate: String(w.closeDate), scopeName: String(w.scopeName ?? ""), ageGroup: w.ageGroup ? String(w.ageGroup) : undefined }));
    }),
    part<PortalClub[]>([], async () =>
      (await listPublicClubsByAssociation(id, { limit: 80 })).map((c) => ({ slug: c.slug, name: c.name, shortName: c.shortName, logo: c.logo }))),
  ]);
  return { related, games, ladders, news, events, nominations, clubs };
}
