// lib/nominations/periodScope.ts
// Representative nomination periods belong to the association (or club) that hosts the tournament. The owner chooses, with
// the shared rule in lib/sharing/reach.ts, whether the associations and/or clubs below it also see them.
import type { Db } from "mongodb";
import type { SessionData } from "@/lib/auth/session";
import { currentLoans, loanPeriodFilters } from "@/lib/pool/loans";
import { GLOBAL_SHARING, NO_SHARING, sharedToPerson, type Cond, type Sharing } from "@/lib/sharing/reach";

export interface PeriodOwner { type: "association" | "club"; id: string }
export interface Viewer { superAdmin?: boolean; clubKeys: string[]; associationId?: string | null; /** Nomination periods of the association that a player is on loan to, for the age group they were loaned for. */ loanFilters?: Record<string, unknown>[] }

/** Who owns the periods of a tournament, and how far they are shared by default. */
export function periodOwnerFor(t: { hostType?: string; hostId?: string | null } | null | undefined): { owner: PeriodOwner; sharing: Sharing } | null {
  if (!t?.hostId) return null;
  return t.hostType === "club"
    ? { owner: { type: "club", id: String(t.hostId) }, sharing: NO_SHARING }
    : { owner: { type: "association", id: String(t.hostId) }, sharing: GLOBAL_SHARING };
}

export function viewerFromSession(s: SessionData): Viewer {
  return { superAdmin: s.role === "super-admin", clubKeys: [s.clubId, s.clubSlug].filter(Boolean).map(String), associationId: s.associationId ?? null };
}

/** The periods this viewer may see. Periods saved before owners existed stay visible to everyone until they are re-saved. */
export async function visiblePeriodsFilter(db: Db, v: Viewer): Promise<Cond> {
  if (v.superAdmin) return {};
  const or: Cond[] = [{ ownerId: { $exists: false } }];
  const own = [...v.clubKeys, ...(v.associationId ? [v.associationId] : [])];
  if (own.length) or.push({ ownerId: { $in: own } });
  or.push(...(v.loanFilters ?? []));
  or.push(...(await sharedToPerson(db, { clubKeys: v.clubKeys, associationId: v.associationId }, { type: "ownerType", id: "ownerId" })));
  return { $or: or };
}

/** A member's own club and association (from their record, else their login). */
export function memberViewer(session: SessionData, member: Record<string, any> | null | undefined): Viewer {
  const club = String(member?.membership?.clubId ?? member?.clubId ?? session.clubId ?? "");
  const assoc = String(member?.membership?.associationId ?? member?.associationId ?? session.associationId ?? "");
  return { superAdmin: session.role === "super-admin", clubKeys: [club, session.clubSlug].filter(Boolean).map(String), associationId: assoc || null, loanFilters: loanPeriodFilters(currentLoans(member, String(new Date().getFullYear()))) };
}
