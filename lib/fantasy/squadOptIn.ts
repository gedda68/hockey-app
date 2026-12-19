// lib/fantasy/squadOptIn.ts — adults can choose to be pickable in fantasy league squads. Off unless the member turns it on.
// Under 18s are never offered it, and protected members can't take part.
import { ageOn } from "@/lib/privacy/consent";

export const FANTASY_FIELD = "privacy.fantasyPlayer";
export const FANTASY_MIN_AGE = 18;

/** True when this person may be pickable: an adult with a known birth date who isn't a protected member. */
export function canPlayFantasy(dateOfBirth: string | undefined | null, protectedMember = false, on = new Date()): boolean {
  if (protectedMember) return false;
  const age = ageOn(dateOfBirth, on);
  return age !== null && age >= FANTASY_MIN_AGE;
}
