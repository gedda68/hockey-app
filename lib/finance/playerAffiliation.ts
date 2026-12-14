// lib/finance/playerAffiliation.ts — the affiliation count when an association bills the association below it: registered players only.
// Volunteers, club-only members, coaches, managers, officials and everyone else are not counted. Each person counts once, however many
// registrations they hold (two clubs, or a club and a rep side). Pure.
import { ageGroupOf, emptyCounts, emptyRoleCounts, roleKindOf, type GroupCounts, type RoleCounts } from "@/lib/finance/affiliation";
import { isPlayerRole } from "@/lib/members/blueCard";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const PAID = new Set(["active", "financial"]);
export const isPlayerRegistration = (r: Doc): boolean => {
  if (!PAID.has(String(r?.status ?? "").toLowerCase())) return false;
  const roles = [...(Array.isArray(r?.roleIds) ? r.roleIds : []), ...(r?.roleId ? [r.roleId] : [])];
  return roles.some(isPlayerRole);
};

/** Registered players by age group on `ageDay` (31 December of the fee year). `dobs` maps member id to date of birth. */
export function playerCounts(registrations: Doc[], dobs: Map<string, unknown>, ageDay: string): GroupCounts {
  const c = emptyCounts();
  const seen = new Set<string>();
  for (const r of registrations) {
    const id = String(r?.memberId ?? "");
    if (!id || seen.has(id) || !isPlayerRegistration(r)) continue;
    seen.add(id);
    const g = ageGroupOf(dobs.get(id), ageDay);
    c[g.group]++;
    if (g.unknown) c.unknownAge++;
  }
  return c;
}

/**
 * Registered people in the charged roles (coach, manager, physio, umpire, technical official). Each person counts once per role, and
 * anyone who also plays this year is a player, not a role-holder: players already pay the player rate.
 */
export function roleCounts(registrations: Doc[]): RoleCounts {
  const players = new Set<string>();
  for (const r of registrations) if (isPlayerRegistration(r)) players.add(String(r?.memberId ?? ""));
  const c = emptyRoleCounts();
  const seen = new Set<string>();
  for (const r of registrations) {
    const id = String(r?.memberId ?? "");
    if (!id || players.has(id) || !PAID.has(String(r?.status ?? "").toLowerCase())) continue;
    const roles = [...(Array.isArray(r?.roleIds) ? r.roleIds : []), ...(r?.roleId ? [r.roleId] : [])];
    for (const role of roles) {
      const kind = roleKindOf(role);
      if (!kind || seen.has(`${id}|${kind}`)) continue;
      seen.add(`${id}|${kind}`);
      c[kind]++;
    }
  }
  return c;
}
