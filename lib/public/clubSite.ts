// lib/public/clubSite.ts
// Everything a club's PUBLIC home page shows: results, next games, news, events, the parent association's events and
// open nominations, sponsors and a photo gallery. Public data only: no member lists, no counts, no admin tools.
// Each part is loaded on its own, so one failing never blanks the page.

import type { Db } from "mongodb";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { getMatches } from "@/lib/data/matches";
import { getPublicNewsFlowdownForClub } from "@/lib/data/newsFlowdown";
import { listHomeGalleryImageUrlsForTenant } from "@/lib/data/homeGallery";
import { normalizePublicPartners, type PublicSitePartner } from "@/lib/tenant/tenantPartners";
import { sanitizeCommitteeForPublic, type PublicContactRow } from "@/lib/portal/publicContacts";
import type { PublicTenantPayload } from "@/lib/tenant/portalHost";

export interface SiteClub {
  id: string; slug: string; name: string; shortName?: string; logo?: string; established?: string;
  about?: string; tagline?: string; associationId?: string; associationName?: string;
  colors: { primary: string; secondary: string };
}
export interface SiteMatch { id: string; division: string; round?: string; when: string; venue?: string; home: string; away: string; homeScore?: number; awayScore?: number; status: string; ours: "home" | "away" }
export interface SiteEvent { id: string; title: string; start: string; location?: string; category?: string }
export interface SiteNomination { id: string; title: string; closeDate: string; scopeName: string; ageGroup?: string }
export interface SiteNews { id: string; title: string; date?: string; image?: string; snippet: string }

export interface ClubSiteData {
  club: SiteClub;
  results: SiteMatch[];
  next: SiteMatch[];
  news: SiteNews[];
  events: SiteEvent[];
  associationEvents: SiteEvent[];
  nominations: SiteNomination[];
  sponsors: PublicSitePartner[];
  gallery: string[];
  contacts: PublicContactRow[];
}

async function part<T>(fallback: T, fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) { console.error("[clubSite]", e instanceof Error ? e.message : e); return fallback; }
}

const plain = (html: string, max = 160) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : typeof v === "string" ? v : "");

export async function resolveSiteClub(db: Db, key: string): Promise<(SiteClub & { raw: Record<string, unknown> }) | null> {
  const c = (await db.collection("clubs").findOne({ $or: [{ slug: key }, { id: key }] })) as Record<string, unknown> | null;
  if (!c) return null;
  const colors = (c.colors ?? {}) as Record<string, string | undefined>;
  const assocId = String(c.associationId ?? c.parentAssociationId ?? "");
  const assoc = assocId ? await db.collection("associations").findOne({ associationId: assocId }, { projection: { name: 1 } }) : null;
  return {
    id: String(c.id ?? ""), slug: String(c.slug ?? c.id ?? key), name: String(c.name ?? c.title ?? ""),
    shortName: c.shortName ? String(c.shortName) : undefined, logo: c.logo ? String(c.logo) : undefined,
    established: c.established ? String(c.established) : undefined,
    about: typeof c.about === "string" ? c.about : typeof c.description === "string" ? c.description : undefined,
    tagline: typeof c.tagline === "string" ? c.tagline : undefined,
    associationId: assocId || undefined, associationName: assoc?.name ? String(assoc.name) : undefined,
    colors: { primary: colors.primaryColor || colors.primary || "#06054e", secondary: colors.secondaryColor || colors.secondary || "#090836" },
    raw: c,
  };
}

export async function loadClubSiteData(key: string, tenant: PublicTenantPayload | null): Promise<ClubSiteData | null> {
  const db = (await clientPromise).db(dbName());
  const club = await resolveSiteClub(db, key);
  if (!club) return null;
  const { raw, ...siteClub } = club;
  const now = new Date();

  const [matches, news, events, associationEvents, nominations, gallery] = await Promise.all([
    part<{ results: SiteMatch[]; next: SiteMatch[] }>({ results: [], next: [] }, async () => {
      const teamIds = new Set((await db.collection("teams").find({ clubId: club.id }, { projection: { teamId: 1 } }).toArray()).map((t) => String(t.teamId)));
      if (teamIds.size === 0) return { results: [], next: [] };
      const all = await getMatches(club.associationId ? { owningAssociationId: club.associationId } : undefined);
      const mine: SiteMatch[] = [];
      for (const m of all) {
        const ours = m.homeTeam?.id && teamIds.has(String(m.homeTeam.id)) ? "home" : m.awayTeam?.id && teamIds.has(String(m.awayTeam.id)) ? "away" : null;
        if (!ours) continue;
        mine.push({
          id: String(m.matchId), division: String(m.division ?? ""), round: m.roundLabel ? String(m.roundLabel) : undefined,
          when: String(m.dateTime), venue: m.venue ? String(m.venue) : undefined,
          home: String(m.homeTeam?.name ?? ""), away: String(m.awayTeam?.name ?? ""),
          homeScore: m.score?.home, awayScore: m.score?.away, status: String(m.status), ours,
        });
      }
      const results = mine.filter((m) => m.homeScore != null && m.awayScore != null).sort((a, b) => b.when.localeCompare(a.when)).slice(0, 5);
      const next = mine.filter((m) => m.homeScore == null && new Date(m.when).getTime() >= now.getTime()).sort((a, b) => a.when.localeCompare(b.when)).slice(0, 5);
      return { results, next };
    }),
    part<SiteNews[]>([], async () => {
      const bundle = await getPublicNewsFlowdownForClub(club.id, { perSectionLimit: 6 });
      const seen = new Set<string>();
      const items: SiteNews[] = [];
      for (const sec of bundle.sections) for (const n of sec.items) {
        if (seen.has(n.id)) continue;
        seen.add(n.id);
        items.push({ id: n.id, title: n.title, date: n.publishDate ? iso(n.publishDate) : undefined, image: n.imageUrl ?? n.image, snippet: plain(n.content ?? "") });
      }
      return items.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")).slice(0, 6);
    }),
    part<SiteEvent[]>([], async () => queryEvents(db, [{ "organization.id": club.id }, { "organization.clubId": club.id }, { "references.clubId": club.id }], now)),
    part<SiteEvent[]>([], async () => club.associationId
      ? queryEvents(db, [{ "organization.id": club.associationId }, { "references.associationId": club.associationId, calendarPropagation: { $in: ["global", "association", "club"] } }], now)
      : []),
    part<SiteNomination[]>([], async () => {
      const today = now.toISOString().split("T")[0];
      const scopeIds = [club.id, ...(club.associationId ? [club.associationId] : [])];
      const rows = await db.collection("nomination_windows").find({ status: "open", openDate: { $lte: today }, closeDate: { $gte: today }, scopeId: { $in: scopeIds } }).sort({ closeDate: 1 }).limit(6).toArray();
      return rows.map((w) => ({ id: String(w.windowId ?? w._id), title: String(w.title ?? "Nominations open"), closeDate: String(w.closeDate), scopeName: String(w.scopeName ?? ""), ageGroup: w.ageGroup ? String(w.ageGroup) : undefined }));
    }),
    part<string[]>([], async () => (await listHomeGalleryImageUrlsForTenant(tenant)).slice(0, 8)),
  ]);

  let sponsors = normalizePublicPartners(raw.publicPartners);
  if (sponsors.length === 0 && club.associationId) {
    sponsors = await part<PublicSitePartner[]>([], async () => {
      const a = await db.collection("associations").findOne({ associationId: club.associationId }, { projection: { branding: 1 } });
      return normalizePublicPartners((a?.branding as { partners?: unknown } | undefined)?.partners);
    });
  }

  return { club: siteClub, ...matches, news, events, associationEvents, nominations, sponsors, gallery, contacts: sanitizeCommitteeForPublic(raw.committee) };
}

async function queryEvents(db: Db, or: Record<string, unknown>[], now: Date): Promise<SiteEvent[]> {
  const rows = await db.collection("events").find({ deleted: { $ne: true }, status: { $in: ["scheduled", "postponed"] }, visibility: "public", startDate: { $gte: now }, $or: or }).sort({ startDate: 1 }).limit(6).toArray();
  return rows.map((e) => ({ id: String(e.id ?? e._id), title: String(e.title ?? "Event"), start: iso(e.startDate), location: typeof e.location === "string" ? e.location : (e.location as { name?: string } | undefined)?.name, category: typeof e.category === "string" ? e.category : undefined }));
}
