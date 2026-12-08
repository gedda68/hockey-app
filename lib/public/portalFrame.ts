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
import type { PublicTenantPayload } from "@/lib/tenant/portalHost";
import type { UpcomingLite } from "@/components/website/home/HomeDivisionExplorer";

export type PortalNews = { id: string; title: string; date?: string };
export type PortalClub = { slug: string; name: string; shortName?: string; logo?: string };
export type PortalFrameData = {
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

export async function loadPortalFrameData(tenant: PublicTenantPayload): Promise<PortalFrameData> {
  const id = tenant.id;
  const [games, ladders, news, events, nominations, clubs] = await Promise.all([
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
  return { games, ladders, news, events, nominations, clubs };
}
