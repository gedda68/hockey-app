// lib/data/matchOfficials.ts — the umpires and technical officials of a match, shown by name and role on the public match
// centre, each linking to that person's public officials page. Declined appointments are not shown.
import type { Db } from "mongodb";
import { memberPublicName } from "@/lib/data/matchPlayers";

export type OfficialGroup = "umpire" | "technical";
export interface PublicMatchOfficial { memberId: string; name: string; roleLabel: string; reserve: boolean; href: string; group: OfficialGroup }
type Slot = { umpireType?: string; umpireId?: string; roleKey?: string; allocationStatus?: string; isStandby?: boolean };

export const publicOfficialHref = (memberId: string) => `/competitions/officials/${encodeURIComponent(memberId)}`;

/** "scoring_judge" → "Scoring judge"; "Match Umpire 1" stays as written. */
export function officialRoleLabel(slot: Pick<Slot, "umpireType" | "roleKey">): string {
  const raw = String(slot.roleKey || slot.umpireType || "Official").trim();
  if (/^[a-z0-9]+(_[a-z0-9]+)*$/.test(raw)) { const w = raw.replace(/_/g, " "); return w.charAt(0).toUpperCase() + w.slice(1); }
  return raw;
}

/** On-field umpires (including reserves) are one group; scorers, timekeepers and other technical officials the other. */
export function officialGroup(slot: Pick<Slot, "umpireType" | "roleKey">): OfficialGroup {
  if (slot.roleKey) return "technical";
  const t = String(slot.umpireType ?? "");
  return /umpire/i.test(t) && !/technical/i.test(t) ? "umpire" : "technical";
}

export const isShown = (s: Slot): boolean => !!s.umpireId && s.allocationStatus !== "declined";

export async function loadMatchOfficials(db: Db, slots: Slot[] | null | undefined): Promise<PublicMatchOfficial[]> {
  const shown = (slots ?? []).filter(isShown);
  if (!shown.length) return [];
  const ids = [...new Set(shown.map((s) => String(s.umpireId)))];
  const members = await db.collection("members").find({ memberId: { $in: ids } }, { projection: { memberId: 1, personalInfo: 1 } }).toArray();
  const byId = new Map(members.map((m) => [String(m.memberId), m]));
  return shown.map((s) => ({
    memberId: String(s.umpireId),
    name: memberPublicName(byId.get(String(s.umpireId)), "Official"),
    roleLabel: officialRoleLabel(s),
    reserve: s.isStandby === true || /reserve/i.test(String(s.umpireType ?? "")),
    href: publicOfficialHref(String(s.umpireId)),
    group: officialGroup(s),
  }));
}
