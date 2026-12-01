// lib/nominations/playerEligible.ts
// Whether a signed-in member can nominate as a PLAYER for an open age group: holds a player role, is inside the age
// group's range for the season, and fits the tournament's gender. Drives the "nominations are open" login banner.

import { isEligibleForAgeGroup } from "@/types/nominations";
import { normaliseGender } from "@/lib/nominations/evaluateEligibility";
import { isPlayerRole } from "@/lib/members/blueCard";

export function playerEligible(
  m: { dateOfBirth?: unknown; gender?: unknown; roles: string[] },
  ageGroup: string,
  season: number,
  tournamentGender: string,
  band?: { minAge: number; maxAge: number | null } | null,
): boolean {
  if (!m.roles.some(isPlayerRole)) return false;
  if (!m.dateOfBirth || !isEligibleForAgeGroup(String(m.dateOfBirth), ageGroup, season, band)) return false;
  if (tournamentGender === "male" || tournamentGender === "female") {
    const g = normaliseGender(m.gender);
    if (g && g !== tournamentGender) return false;
  }
  return true;
}
