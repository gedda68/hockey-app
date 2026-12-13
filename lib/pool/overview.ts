// lib/pool/overview.ts — the pools as separate lists, one per gender, age group and level, e.g. "Under 16 Boys · State".
// Each row shows the player, where they play, their position, and either that they are still available or who they are loaned to.
import { GENDER_LABEL, TIER_LABEL, type Gender, type PoolOffer, type Tier } from "@/lib/pool/rules";


/** Statuses that appear on a pool list: available, being asked for, or loaned. Offers still waiting for approval, and ended ones, do not. */
export const LISTED = ["in_pool", "requested", "awaiting_acceptance", "awaiting_consent", "awaiting_payment", "loaned"];

const junior = (ageGroup: string) => /^under\s/i.test(ageGroup);
/** "Under 16 Boys", "Opens Women", "Masters 40 Women". Juniors are boys and girls; Opens and Masters are men and women. */
export function poolName(ageGroup: string, gender: Gender, tier: Tier): string {
  const who = junior(ageGroup) ? (gender === "male" ? "Boys" : "Girls") : (gender === "male" ? "Men" : "Women");
  return `${ageGroup} ${who} · ${TIER_LABEL[tier]}`;
}
export const poolKey = (o: Pick<PoolOffer, "ageGroup" | "gender" | "tier" | "seasonYear">) => `${o.seasonYear}|${o.tier}|${o.gender ?? "?"}|${o.ageGroup}`;

export interface PoolRow {
  poolId: string; name: string; nameHidden: boolean; clubName: string; associationName: string; teamName: string; position: string;
  /** True only when nobody has asked for the player, so any association at the same level can still pick them up. */
  available: boolean; status: PoolOffer["status"];
  /** Who has asked for or been given the player, and for which tournament. */
  loanedTo?: { associationName: string; tournamentName: string; confirmed: boolean }; own: boolean;
}
export interface PoolList { key: string; title: string; gender: Gender; ageGroup: string; tier: Tier; seasonYear: string; genderLabel: string; availableCount: number; rows: PoolRow[] }

export function buildPools(offers: PoolOffer[], teamsByMember: Map<string, { teamName: string; position: string }>, actingAssociationId: string): PoolList[] {
  const lists = new Map<string, PoolList>();
  for (const o of offers) {
    if (!LISTED.includes(o.status) || !o.gender) continue;
    const key = poolKey(o);
    let l = lists.get(key);
    if (!l) { l = { key, title: poolName(o.ageGroup, o.gender, o.tier), gender: o.gender, ageGroup: o.ageGroup, tier: o.tier, seasonYear: o.seasonYear, genderLabel: GENDER_LABEL[o.gender], availableCount: 0, rows: [] }; lists.set(key, l); }
    const own = o.associationId === actingAssociationId;
    // Other associations see a first name and last initial until the player has been accepted for a tournament.
    const revealed = own || ["awaiting_consent", "awaiting_payment", "loaned"].includes(o.status);
    const t = teamsByMember.get(o.memberId);
    const available = o.status === "in_pool";
    if (available) l.availableCount++;
    l.rows.push({
      poolId: o.poolId, name: revealed ? o.memberName : `${o.firstName ?? ""} ${o.lastInitial ?? ""}.`.trim(), nameHidden: !revealed,
      clubName: o.clubName ?? "", associationName: o.associationName ?? "", teamName: t?.teamName ?? "", position: t?.position ?? "", available, status: o.status, own,
      ...(o.request ? { loanedTo: { associationName: o.request.associationName ?? "", tournamentName: o.request.tournamentName, confirmed: o.status === "loaned" } } : {}),
    });
  }
  const out = [...lists.values()];
  for (const l of out) l.rows.sort((a, b) => Number(b.available) - Number(a.available) || a.name.localeCompare(b.name));
  return out.sort((a, b) => a.gender.localeCompare(b.gender) || a.title.localeCompare(b.title));
}
