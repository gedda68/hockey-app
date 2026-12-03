// Registration fees for a new member, taken from the fee schedule (the `fees[]` list on the club and on each association
// above it, edited at /admin/fees) according to what the member will do and their age: a junior or senior player,
// an umpire or coach, a volunteer. Association fees are added automatically; the club's fees are the member's to confirm.

import type { Db } from "mongodb";
import { categorise, feeLines, sumFees, type FeeLine, type Level } from "@/lib/registrations/pricing";
import { CATEGORY_LABEL, type RegistrationCategory } from "@/lib/registrations/categories";
import type { UserRole } from "@/lib/types/roles";

export type RoleKind = "player" | "coach" | "umpire" | "technical-official" | "manager" | "selector" | "volunteer";

/** What a club-named membership role means for fees ("Goalkeeper" is a player, "Referee" an umpire). Unknown names count as volunteering. */
export function roleKind(name: string): RoleKind {
  const n = name.toLowerCase();
  if (/player|goal ?keeper|\bkeeper\b|athlete/.test(n)) return "player";
  if (/coach/.test(n)) return "coach";
  if (/umpire|referee/.test(n)) return "umpire";
  if (/technical|official|scorer|timekeeper/.test(n)) return "technical-official";
  if (/manager/.test(n)) return "manager";
  if (/selector/.test(n)) return "selector";
  return "volunteer";
}

const PRIORITY: RoleKind[] = ["player", "coach", "umpire", "technical-official", "manager", "selector", "volunteer"];
const AS_USER_ROLE: Record<RoleKind, UserRole> = { player: "player", coach: "coach", umpire: "umpire", "technical-official": "technical-official", manager: "manager", selector: "member", volunteer: "volunteer" };

/** The one system role the registration request is made for: the most involved thing they will do. */
export function primaryUserRole(kinds: RoleKind[]): UserRole {
  const k = PRIORITY.find((p) => kinds.includes(p));
  return k ? AS_USER_ROLE[k] : "member";
}

export interface FeeQuote {
  category: RegistrationCategory;
  categoryLabel: string;
  /** Association fees come with every registration; club fees (selectable) are the member's to confirm. */
  lines: (FeeLine & { selectable: boolean })[];
}

/** Itemised fees from the schedule for these levels. Age comes from the date of birth in the season year. */
export function quoteFor(levels: Level[], o: { kinds: RoleKind[]; dateOfBirth: string; season: number }): FeeQuote {
  const category = categorise({ roles: o.kinds, personalInfo: { dateOfBirth: o.dateOfBirth } }, o.season);
  return { category, categoryLabel: CATEGORY_LABEL[category], lines: feeLines(category, levels).map((l) => ({ ...l, selectable: l.type === "club" })) };
}

/** What is payable given which selectable (club) lines the member kept. Unknown ids are ignored; association lines always count. */
export function payable(q: FeeQuote, chosenIds: string[] | undefined): { lines: FeeQuote["lines"]; totalDollars: number } {
  const keep = chosenIds === undefined ? null : new Set(chosenIds);
  const lines = q.lines.filter((l) => !l.selectable || keep === null || keep.has(l.itemId));
  return { lines, totalDollars: sumFees(lines) };
}

/** The club, then every association above it, nearest first - each with its own fee list. */
export async function loadLevels(db: Db, club: Record<string, unknown>): Promise<Level[]> {
  const clubId = String(club.id ?? club.clubId);
  const levels: Level[] = [{ kind: "club", id: clubId, name: String(club.name ?? clubId), fees: club.fees }];
  const seen = new Set<string>();
  let cur = club.parentAssociationId ? ((await db.collection("associations").findOne({ associationId: String(club.parentAssociationId) })) as Record<string, unknown> | null) : null;
  const chain: Record<string, unknown>[] = [];
  while (cur && !seen.has(String(cur.associationId)) && chain.length < 8) {
    seen.add(String(cur.associationId)); chain.push(cur);
    cur = cur.parentAssociationId ? ((await db.collection("associations").findOne({ associationId: String(cur.parentAssociationId) })) as Record<string, unknown> | null) : null;
  }
  chain.forEach((a, i) => levels.push({ kind: "association", id: String(a.associationId), name: String(a.name ?? a.associationId), hierarchyLevel: chain.length - 1 - i, fees: a.fees }));
  return levels;
}
