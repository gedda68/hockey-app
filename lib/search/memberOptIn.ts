// lib/search/memberOptIn.ts — adults can choose to be found by name on their own club's website search.
// Off unless the member turns it on. Under 18s can't be listed (a parent or guardian would need to decide, so we don't offer it).
import { ageOn } from "@/lib/privacy/consent";

export const LISTED_FIELD = "privacy.listedInClubSearch";
export const LISTING_MIN_AGE = 18;

/** True when this person may be listed: an adult, with a known birth date. */
export function canBeListed(dateOfBirth: string | undefined | null, on = new Date()): boolean {
  const age = ageOn(dateOfBirth, on);
  return age !== null && age >= LISTING_MIN_AGE;
}

/** Pure: members who opted in and are still adults, in the shape the search hits use. */
export function optedInHits(
  members: Array<Record<string, unknown>>,
  nameOf: (m: Record<string, unknown>) => string,
  on = new Date(),
): Array<{ memberId: string; displayName: string; clubId: string }> {
  const out: Array<{ memberId: string; displayName: string; clubId: string }> = [];
  for (const m of members) {
    const priv = (m.privacy as Record<string, unknown> | undefined) ?? {};
    if (priv.listedInClubSearch !== true) continue;
    const dob = (m.personalInfo as Record<string, unknown> | undefined)?.dateOfBirth;
    if (!canBeListed(typeof dob === "string" ? dob : dob instanceof Date ? dob.toISOString() : undefined, on)) continue;
    const memberId = String(m.memberId ?? "").trim();
    const displayName = nameOf(m);
    if (!memberId || !displayName) continue;
    const clubId = String((m.membership as Record<string, unknown> | undefined)?.clubId ?? m.clubId ?? "");
    out.push({ memberId, displayName, clubId });
  }
  return out;
}
