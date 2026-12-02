// lib/public/clubSidebar.ts
// Data for the two sidebars every public club page shows: sponsors on the left, next games (the whole upcoming
// week) and latest results on the right. Public data only.

import type { Db } from "mongodb";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { getMatches } from "@/lib/data/matches";
import { normalizePublicPartners, type PublicSitePartner } from "@/lib/tenant/tenantPartners";
import { resolveSiteClub, type SiteMatch, type SiteNomination } from "@/lib/public/clubSite";
import { loadClubLive, type LiveMatch } from "@/lib/public/clubLive";
import { upcomingWeek } from "@/lib/public/weekWindow";

export interface ClubSidebarData {
  /** Open representative / selection nominations from the club and its association */
  nominations: SiteNomination[];
  sponsors: PublicSitePartner[];
  next: SiteMatch[];
  /** Monday (epoch ms) of the week the next games are in, and whether that is the current week */
  nextWeekStart: number | null;
  nextIsThisWeek: boolean;
  results: SiteMatch[];
  /** Games in progress right now */
  live: LiveMatch[];
}

export const EMPTY_SIDEBAR: ClubSidebarData = { nominations: [], sponsors: [], next: [], nextWeekStart: null, nextIsThisWeek: false, results: [], live: [] };

/** Every game (played or not) involving one of the club's teams. */
export async function loadClubMatches(db: Db, club: { id: string; associationId?: string }): Promise<SiteMatch[]> {
  const teamIds = new Set((await db.collection("teams").find({ clubId: club.id }, { projection: { teamId: 1 } }).toArray()).map((t) => String(t.teamId)));
  if (teamIds.size === 0) return [];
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
      teamId: String(ours === "home" ? m.homeTeam?.id : m.awayTeam?.id),
    });
  }
  return mine;
}

export const latestResults = (mine: SiteMatch[], n = 5) =>
  mine.filter((m) => m.homeScore != null && m.awayScore != null).sort((a, b) => b.when.localeCompare(a.when)).slice(0, n);

export const nextGamesByTeam = (mine: SiteMatch[], now = new Date()) => {
  const out = new Map<string, SiteMatch>();
  for (const m of mine.filter((g) => g.homeScore == null && new Date(g.when).getTime() >= now.getTime()).sort((a, b) => a.when.localeCompare(b.when)))
    if (m.teamId && !out.has(m.teamId)) out.set(m.teamId, m);
  return out;
};

export async function loadClubSidebar(key: string): Promise<ClubSidebarData> {
  try {
    const db = (await clientPromise).db(dbName());
    const club = await resolveSiteClub(db, key);
    if (!club) return EMPTY_SIDEBAR;

    const nominationsP = (async () => {
      const today = new Date().toISOString().split("T")[0];
      const scopeIds = [club.id, ...(club.associationId ? [club.associationId] : [])];
      const rows = await db.collection("nomination_windows").find({ status: "open", openDate: { $lte: today }, closeDate: { $gte: today }, scopeId: { $in: scopeIds } }).sort({ closeDate: 1 }).limit(6).toArray();
      return rows.map((w): SiteNomination => ({ id: String(w.windowId ?? w._id), title: String(w.title ?? "Nominations open"), closeDate: String(w.closeDate), scopeName: String(w.scopeName ?? ""), ageGroup: w.ageGroup ? String(w.ageGroup) : undefined }));
    })().catch(() => [] as SiteNomination[]);

    const [mine, sponsors, nominations, live] = await Promise.all([
      loadClubMatches(db, club).catch((e) => { console.error("[clubSidebar] matches", e instanceof Error ? e.message : e); return [] as SiteMatch[]; }),
      (async () => {
        let list = normalizePublicPartners(club.raw.publicPartners);
        if (list.length === 0 && club.associationId) {
          const a = await db.collection("associations").findOne({ associationId: club.associationId }, { projection: { branding: 1 } });
          list = normalizePublicPartners((a?.branding as { partners?: unknown } | undefined)?.partners);
        }
        return list;
      })().catch(() => [] as PublicSitePartner[]),
      nominationsP,
      loadClubLive(db, club).catch(() => [] as LiveMatch[]),
    ]);

    const week = upcomingWeek(mine.filter((m) => m.homeScore == null), new Date());
    return { nominations, sponsors, next: week.games, nextWeekStart: week.weekStart, nextIsThisWeek: week.isThisWeek, results: latestResults(mine), live };
  } catch (e) {
    console.error("[clubSidebar]", e instanceof Error ? e.message : e);
    return EMPTY_SIDEBAR;
  }
}
