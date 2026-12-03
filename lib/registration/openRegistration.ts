// Open (no invite link) self-registration for a new club member: what the club offers, at what fee, for which season.
// A club can switch it off (openRegistration: false) to stay invite-only.

import type { Db } from "mongodb";
import { buildFeeDescription, resolveFeeWithFallback } from "@/lib/fees/feeSchedule";
import { upcomingSeasonYearFor } from "@/lib/cron/seasonHelpers";
import { getRoleDefinition, getRoleLabel } from "@/lib/types/roles";
import type { UserRole } from "@/lib/types/roles";
import type { FeeScheduleEntry } from "@/types/feeSchedule";
import type { ResolvedRoleOption } from "@/types/inviteTokens";

/** The roles a brand-new member can pick for themselves. */
export const OPEN_REGISTRATION_ROLES: UserRole[] = ["player", "member", "volunteer", "parent"];

export type OpenRegistration =
  | { ok: true; club: Record<string, unknown>; clubId: string; clubName: string; clubSlug: string; associationId: string | null; seasonYear: string; roleOptions: ResolvedRoleOption[] }
  | { ok: false; status: number; error: string };

export async function loadOpenRegistration(db: Db, clubKey: string, now: Date = new Date()): Promise<OpenRegistration> {
  const club = (await db.collection("clubs").findOne({ $or: [{ slug: clubKey }, { id: clubKey }] })) as Record<string, unknown> | null;
  if (!club) return { ok: false, status: 404, error: "Club not found" };
  if (club.openRegistration === false) return { ok: false, status: 403, error: "This club takes new members by invitation. Please ask the club for an invite link." };
  const clubId = String(club.id), clubName = String(club.name), clubSlug = String(club.slug ?? club.id);
  const associationId = (club.parentAssociationId as string | undefined) ?? (club.associationId as string | undefined) ?? null;
  const assoc = associationId ? ((await db.collection("associations").findOne({ id: associationId })) as Record<string, unknown> | null) : null;
  const seasonYear = upcomingSeasonYearFor(Number(assoc?.seasonStartMonth) >= 1 && Number(assoc?.seasonStartMonth) <= 12 ? Number(assoc?.seasonStartMonth) : 1, now);
  const clubFees = (club.feeSchedule as FeeScheduleEntry[] | undefined) ?? null, assocFees = (assoc?.feeSchedule as FeeScheduleEntry[] | undefined) ?? null;
  const roleOptions: ResolvedRoleOption[] = OPEN_REGISTRATION_ROLES.map((role) => {
    const def = getRoleDefinition(role), label = getRoleLabel(role), fee = resolveFeeWithFallback(clubFees, assocFees, role, seasonYear);
    if (def?.requiresFee && fee) return { role, label, requiresFee: true, feeAmountCents: fee.amountCents, feeDescription: buildFeeDescription(fee, label, clubName), gstIncluded: fee.gstIncluded };
    return { role, label, requiresFee: def?.requiresFee ?? false };
  });
  return { ok: true, club, clubId, clubName, clubSlug, associationId, seasonYear, roleOptions };
}
