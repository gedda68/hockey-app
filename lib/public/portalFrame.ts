// lib/public/portalFrame.ts
// Everything the association portal's persistent frame shows on every page: next games, ladder choices, news, events,
// open nominations and clubs. Public data only. Each part loads on its own so one failing never blanks the frame.

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { TtlCache } from "@/lib/cache/ttlCache";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { getUpcomingMatches } from "@/lib/data/matches";
import { getPublicNewsItems } from "@/lib/data/publicNews";
import { associationEventConditions, associationChain } from "@/lib/events/visibility";
import { queryEvents, type SiteEvent, type SiteNomination } from "@/lib/public/clubSite";
import { listPublicClubsByAssociation } from "@/lib/public/publicClubs";
import { listPublicLeagues } from "@/lib/public/publicLeagues";
import { associationLogoUrls } from "@/lib/brand/logoCandidates";
import { associationPortalPageUrl } from "@/lib/tenant/subdomainUrls";
import type { PublicTenantPayload } from "@/lib/tenant/portalHost";
import type { UpcomingLite } from "@/components/website/home/HomeDivisionExplorer";

export type PortalNews = { id: string; title: string; date?: string };
export type PortalClub = { slug: string; name: string; shortName?: string; logo?: string };
export type RelatedAssociation = { id: string; name: string; logo?: string; href: string; code?: string; /** Every file name to try, in order, until one loads. */ logos?: string[] };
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
  /** Associations that report directly to this one (shown in place of clubs when there are no clubs). */
  members: RelatedAssociation[];
};

/** Loads one part of the frame. A failure gives the fallback and marks the whole frame degraded, so it isn't kept. */
function partOf(state: { failed: number }) {
  return async function part<T>(fallback: T, fn: () => Promise<T>): Promise<T> {
    try { return await fn(); } catch (e) { state.failed++; console.error("[portalFrame]", e instanceof Error ? e.message : e); return fallback; }
  };
}

/** The frame is read on every page view and changes rarely, so each association's is kept for a minute. */
export const FRAME_TTL_MS = 60_000, DEGRADED_TTL_MS = 0;
const frames = new TtlCache<PortalFrameData>({ maxEntries: 200 });
/** Drop the kept frames (all of them: a change to one association shows in its neighbours' footers too). */
export const invalidatePortalFrames = (): void => frames.invalidate();

let shippedLogos: Set<string> | null | undefined;
/** The file names in public/icons/associations, read once. null when that folder can't be read (for example on a host that serves public files from a CDN). */
function loadShippedLogos(): Set<string> | null {
  if (shippedLogos !== undefined) return shippedLogos;
  try { shippedLogos = new Set(readdirSync(join(process.cwd(), "public", "icons", "associations"))); } catch { shippedLogos = null; }
  return shippedLogos;
}

/** Drop guesses at shipped files that don't exist, so the browser isn't sent to fetch (and 404 on) each file type in turn. Saved logos and unreadable folders are left alone. */
export function onlyShippedLogos(urls: string[], shipped: Set<string> | null = loadShippedLogos()): string[] {
  if (!shipped) return urls;
  const prefix = "/icons/associations/";
  const kept = urls.filter((u) => {
    if (!u.startsWith(prefix)) return true;
    const rest = u.slice(prefix.length);
    return !rest.includes("/") && shipped.has(decodeURIComponent(rest));
  });
  return kept;
}

/** A logo for an association: what it has saved, else the file named after it in public/icons/associations (id.png). */
/** Every logo to try for an association: the one it saved, then public/icons/associations/<id>.<ext>. */
export function associationLogoCandidates(d: Record<string, unknown>): string[] {
  const b = (d.branding ?? {}) as Record<string, unknown>;
  const saved = [b.logo, b.logoUrl, d.logo].find((v) => typeof v === "string" && v.trim()) as string | undefined;
  return onlyShippedLogos(associationLogoUrls(String(d.associationId), saved));
}

export function associationLogo(d: Record<string, unknown>): string {
  return associationLogoCandidates(d)[0] ?? "";
}

export function relatedFromDoc(d: Record<string, unknown>): RelatedAssociation {
  return {
    id: String(d.associationId), name: String(d.name || d.fullName || d.associationId), code: d.code ? String(d.code) : undefined,
    logo: associationLogo(d), logos: associationLogoCandidates(d),
    href: associationPortalPageUrl({ code: d.code as string | undefined, portalSlug: d.portalSlug as string | undefined }, "/"),
  };
}

/** The active associations that report directly to `associationId`. */
export async function loadMemberAssociations(associationId: string): Promise<RelatedAssociation[]> {
  const db = (await clientPromise).db(dbName());
  const rows = await db.collection("associations")
    .find({ parentAssociationId: associationId, active: { $ne: false }, status: { $nin: ["inactive", "archived"] } }, { projection: { associationId: 1, name: 1, fullName: 1, code: 1, portalSlug: 1, branding: 1, logo: 1 } })
    .sort({ name: 1 }).limit(2000).toArray();
  return rows.map(relatedFromDoc);
}

/** The associations above this one (nearest first) and the others under the same parent, each linking to its own portal. */
export async function loadRelatedAssociations(associationId: string): Promise<RelatedAssociations> {
  const db = (await clientPromise).db(dbName());
  const chain = await associationChain(db, associationId);
  const parentId = chain[1];
  const active = { active: { $ne: false }, status: { $nin: ["inactive", "archived"] } };
  const proj = { associationId: 1, name: 1, fullName: 1, code: 1, portalSlug: 1, branding: 1, logo: 1 };
  const aboveIds = chain.slice(1);
  const [aboveDocs, siblingDocs] = await Promise.all([
    aboveIds.length ? db.collection("associations").find({ associationId: { $in: aboveIds }, ...active }, { projection: proj }).toArray() : Promise.resolve([]),
    parentId ? db.collection("associations").find({ parentAssociationId: parentId, associationId: { $ne: associationId }, ...active }, { projection: proj }).sort({ name: 1 }).limit(2000).toArray() : Promise.resolve([]),
  ]);
  const toRel = relatedFromDoc;
  const order = new Map(aboveIds.map((id, i) => [id, i]));
  return {
    above: aboveDocs.sort((a, b) => (order.get(String(a.associationId)) ?? 0) - (order.get(String(b.associationId)) ?? 0)).map(toRel),
    alongside: siblingDocs.map(toRel),
  };
}

/** The associations a club answers to: the one it belongs to, then those above it, nearest first. */
export async function loadClubGoverningBodies(clubId: string): Promise<RelatedAssociation[]> {
  if (!clubId) return [];
  const db = (await clientPromise).db(dbName());
  const club = await db.collection("clubs").findOne({ $or: [{ id: clubId }, { clubId }, { slug: clubId }] }, { projection: { parentAssociationId: 1, associationId: 1 } });
  const parentId = String(club?.parentAssociationId ?? club?.associationId ?? "");
  if (!parentId) return [];
  const active = { active: { $ne: false }, status: { $nin: ["inactive", "archived"] } };
  const proj = { associationId: 1, name: 1, fullName: 1, code: 1, portalSlug: 1, branding: 1, logo: 1 };
  const [own, related] = await Promise.all([
    db.collection("associations").findOne({ associationId: parentId, ...active }, { projection: proj }),
    loadRelatedAssociations(parentId),
  ]);
  return [...(own ? [relatedFromDoc(own)] : []), ...related.above];
}

export function loadPortalFrameData(tenant: PublicTenantPayload): Promise<PortalFrameData> {
  return frames.get(tenant.id, async () => {
    const state = { failed: 0 };
    const value = await buildPortalFrame(tenant, partOf(state));
    // A frame with a part missing because something failed is shown once, never kept.
    return { value, ttlMs: state.failed ? DEGRADED_TTL_MS : FRAME_TTL_MS };
  });
}

async function buildPortalFrame(tenant: PublicTenantPayload, part: ReturnType<typeof partOf>): Promise<PortalFrameData> {
  const id = tenant.id;
  const [related, games, ladders, news, events, nominations, clubs, members] = await Promise.all([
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
    part<RelatedAssociation[]>([], () => loadMemberAssociations(id)),
  ]);
  return { related, games, ladders, news, events, nominations, clubs, members };
}
