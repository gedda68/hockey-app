// lib/public/repPages.ts
// Public data for the Representative and Officials pages: published squads, scheduled trials and training, and open
// calls for officials. Public information only: names of announced squad members and their club, session times and
// venues. Never ids, ages, contact details, attendance or private notes. Limited to the portal's own association
// (plus what associations above have shared down); the main site, which has no association, sees everything public.

import type { Db } from "mongodb";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { associationChain, sharedDownConditions } from "@/lib/sharing/reach";
import { bioAccessFor } from "@/lib/people/bioAccess";
import { ambientAssociationId } from "@/lib/public/ambientScope";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const FIELDS = { type: "scopeType", id: "scopeId" };

/** Which nomination windows this portal may show: its own, and those shared down to it. {} = no restriction. */
export async function windowScope(db: Db, associationId: string | null): Promise<Record<string, unknown>> {
  if (!associationId) return {};
  const above = (await associationChain(db, associationId)).slice(1);
  return { $or: [{ scopeType: "association", scopeId: associationId }, ...sharedDownConditions(above, "association", FIELDS)] };
}

export interface SquadMember { name: string; club: string; clubLogo?: string; shadow: boolean; /** Everyone except protected members: opens their public bio. */ memberId?: string; /** Only when the player (or a parent or guardian) has allowed it. */ photo?: string }
export interface PublishedSquad { windowId: string; title: string; ageGroup: string; season: string; scopeName: string; publishedAt?: string; members: SquadMember[] }

export async function loadPublishedSquads(): Promise<{ squads: PublishedSquad[]; seasons: string[] }> {
  const db = (await clientPromise).db(dbName());
  const scope = await windowScope(db, await ambientAssociationId());
  const wins = (await db.collection("nomination_windows").find({ category: "rep-team", status: "published", ...scope }).sort({ publishedAt: -1 }).limit(200).toArray()) as Doc[];
  if (!wins.length) return { squads: [], seasons: [] };
  const noms = (await db.collection("rep_nominations").find({ windowId: { $in: wins.map((w) => w.windowId) }, status: "accepted" }, { projection: { windowId: 1, nomineeName: 1, nomineeId: 1, nomineeType: 1, clubId: 1, clubName: 1, isShadow: 1 } }).toArray()) as Doc[];
  const clubIds = [...new Set(noms.map((n) => String(n.clubId ?? "")).filter(Boolean))];
  const clubs = clubIds.length ? ((await db.collection("clubs").find({ id: { $in: clubIds } }, { projection: { id: 1, logo: 1, iconSrc: 1, name: 1 } }).toArray()) as Doc[]) : [];
  const logo = new Map(clubs.map((c) => [String(c.id), String(c.logo || c.iconSrc || "") || undefined]));
  const access = await bioAccessFor(db, noms.filter((n) => n.nomineeType === "member").map((n) => String(n.nomineeId ?? "")));
  const squads = wins.map((w): PublishedSquad => ({
    windowId: String(w.windowId), title: String(w.title ?? ""), ageGroup: String(w.ageGroup ?? "Representative"), season: String(w.seasonYear ?? ""),
    scopeName: String(w.scopeName ?? ""), publishedAt: w.publishedAt ? String(w.publishedAt) : undefined,
    members: noms.filter((n) => n.windowId === w.windowId).map((n) => ({
      name: String(n.nomineeName ?? "").trim(), club: String(n.clubName ?? ""), clubLogo: logo.get(String(n.clubId ?? "")), shadow: n.isShadow === true, memberId: n.nomineeType === "member" && access.get(String(n.nomineeId))?.bio ? String(n.nomineeId) : undefined, photo: n.nomineeType === "member" ? access.get(String(n.nomineeId))?.photo : undefined,
    })).filter((m) => m.name).sort((a, b) => Number(a.shadow) - Number(b.shadow) || a.name.localeCompare(b.name)),
  })).filter((s) => s.members.length > 0);
  const seasons = [...new Set(squads.map((s) => s.season).filter(Boolean))].sort().reverse();
  return { squads, seasons };
}

export interface RepSession { eventId: string; kind: "trial" | "training" | "camp"; title: string; startsAt: string; endsAt: string; venue?: string; windowTitle: string; ageGroup?: string; scopeName: string }

/** Upcoming scheduled sessions of the given kinds for windows this portal may show. Notes and attendance are never included. */
export async function loadRepSessions(kinds: RepSession["kind"][]): Promise<RepSession[]> {
  const db = (await clientPromise).db(dbName());
  const scope = await windowScope(db, await ambientAssociationId());
  const wins = (await db.collection("nomination_windows").find({ category: "rep-team", status: { $nin: ["draft"] }, ...scope }, { projection: { windowId: 1, title: 1, ageGroup: 1, scopeName: 1 } }).limit(300).toArray()) as Doc[];
  if (!wins.length) return [];
  const byId = new Map(wins.map((w) => [String(w.windowId), w]));
  const evs = (await db.collection("selection_events").find({ windowId: { $in: [...byId.keys()] }, kind: { $in: kinds }, status: "scheduled", endsAt: { $gte: new Date().toISOString() } }, { projection: { attendance: 0, notes: 0 } }).sort({ startsAt: 1 }).limit(100).toArray()) as Doc[];
  return evs.map((e): RepSession => {
    const w = byId.get(String(e.windowId))!;
    return { eventId: String(e.eventId), kind: e.kind, title: String(e.title ?? ""), startsAt: String(e.startsAt), endsAt: String(e.endsAt), venue: e.venue ? String(e.venue) : undefined, windowTitle: String(w.title ?? ""), ageGroup: w.ageGroup ? String(w.ageGroup) : undefined, scopeName: String(w.scopeName ?? "") };
  });
}

export interface OfficialsCall { windowId: string; title: string; role: string; closeDate: string; scopeName: string }

/** Open calls for coaches, umpires, selectors and other officials (position windows). */
export async function loadOfficialsCalls(): Promise<OfficialsCall[]> {
  const db = (await clientPromise).db(dbName());
  const scope = await windowScope(db, await ambientAssociationId());
  const today = new Date().toISOString().split("T")[0];
  const rows = (await db.collection("nomination_windows").find({ category: "assoc-position", status: "open", openDate: { $lte: today }, closeDate: { $gte: today }, ...scope }).sort({ closeDate: 1 }).limit(30).toArray()) as Doc[];
  return rows.map((w) => ({ windowId: String(w.windowId), title: String(w.title ?? ""), role: String(w.positionTitle ?? w.positionRole ?? ""), closeDate: String(w.closeDate), scopeName: String(w.scopeName ?? "") }));
}
