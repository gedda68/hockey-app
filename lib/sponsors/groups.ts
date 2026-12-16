// lib/sponsors/groups.ts
// The sponsor groups a member sees: their club's partners, then each association above it (nearest first).
// Pure: the API loads the club and associations.

import { blockedFor } from "@/lib/sponsors/adRules";
import { applySchedule, todayUtc } from "@/lib/sponsors/schedule";
import { isRestrictedCategory, normalizePublicPartners, type PublicSitePartner } from "@/lib/tenant/tenantPartners";

export interface SponsorGroup {
  label: string;
  scopeType: "club" | "association";
  scopeId: string;
  partners: SponsorShown[];
}

/** A sponsor as shown, with its position in the full list so impressions and clicks still count against the right one. */
export type SponsorShown = PublicSitePartner & { slot: number };

/** Age-restricted sponsors are shown only to people known to be 18 or over; everyone else (younger or age unknown) never gets them. */
export function forViewer(partners: PublicSitePartner[], isAdult: boolean, blocked: ReadonlySet<string> = new Set()): SponsorShown[] {
  return partners
    .map((p, slot) => ({ ...p, slot }))
    .filter((p) => !(p.category && blocked.has(p.category))) // an association above has ruled this kind of sponsor out
    .filter((p) => isAdult || !isRestrictedCategory(p.category));
}

export function sponsorGroups(club: any | null, associations: Map<string, any>, maxLevels = 4, isAdult = false): SponsorGroup[] {
  const out: SponsorGroup[] = [];
  const blocked = blockedFor(club?.parentAssociationId, associations);
  if (club) {
    const partners = forViewer(applySchedule(normalizePublicPartners(club.publicPartners, "adult"), club.partnerSchedule, "portal", todayUtc()), isAdult, blocked);
    if (partners.length) out.push({ label: String(club.name ?? "Club"), scopeType: "club", scopeId: String(club.id ?? club.clubId ?? club.slug ?? ""), partners });
  }
  const seen = new Set<string>();
  let cur = club?.parentAssociationId ? associations.get(String(club.parentAssociationId)) : undefined;
  for (let i = 0; cur && i < maxLevels; i++) {
    const id = String(cur.associationId ?? "");
    if (!id || seen.has(id)) break; // a loop in the data must not hang the page
    seen.add(id);
    const partners = forViewer(applySchedule(normalizePublicPartners(cur.branding?.partners ?? cur.branding?.sponsors, "adult"), cur.partnerSchedule, "portal", todayUtc()), isAdult, blocked);
    if (partners.length) out.push({ label: String(cur.name ?? id), scopeType: "association", scopeId: id, partners });
    cur = cur.parentAssociationId ? associations.get(String(cur.parentAssociationId)) : undefined;
  }
  return out;
}

/** Associations only (no club), for people whose session is at an association. */
export function associationOnlyGroups(start: any | null, associations: Map<string, any>, maxLevels = 4, isAdult = false): SponsorGroup[] {
  return sponsorGroups({ parentAssociationId: start?.associationId }, associations, maxLevels, isAdult);
}
