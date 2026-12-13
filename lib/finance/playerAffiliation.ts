// lib/finance/playerAffiliation.ts — the affiliation count when an association bills the association below it: registered players only.
// Volunteers, club-only members, coaches, managers, officials and everyone else are not counted. Each person counts once, however many
// registrations they hold (two clubs, or a club and a rep side). Pure.
import { ageGroupOf, emptyCounts, type GroupCounts } from "@/lib/finance/affiliation";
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
