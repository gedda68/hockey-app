// lib/sharing/reach.ts
// One rule for how far something an association creates (an event, an announcement, a nomination or selection window,
// an officials' selection) travels down the tree. The owner chooses, separately:
//   • childAssociations: every association reporting to it, at any level below
//   • clubs:             every club reporting to it, at any level below
//   • both = "global"
// Something a club creates is never shared: it stays with that club.
import type { Db } from "mongodb";

export interface Sharing { childAssociations: boolean; clubs: boolean }
export const NO_SHARING: Sharing = { childAssociations: false, clubs: false };
export const GLOBAL_SHARING: Sharing = { childAssociations: true, clubs: true };
export type Cond = Record<string, unknown>;

/** Reads a stored document: the `sharing` field, else the older `calendarPropagation` setting. */
export function sharingOf(doc: { sharing?: Partial<Sharing> | null; calendarPropagation?: string } | null | undefined): Sharing {
  const s = doc?.sharing;
  if (s && typeof s === "object") return { childAssociations: s.childAssociations === true, clubs: s.clubs === true };
  switch (doc?.calendarPropagation) {
    case "global": return GLOBAL_SHARING;
    case "association": case "club": return { childAssociations: false, clubs: true };
    default: return NO_SHARING;
  }
}

/** Cleans what the form sent. Only an association can share anything. */
export function cleanSharing(ownerType: unknown, raw: unknown): Sharing {
  if (ownerType !== "association") return NO_SHARING;
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { childAssociations: r.childAssociations === true, clubs: r.clubs === true };
}

/** The older single setting, kept in step for pages that still read it. */
export function legacyPropagation(s: Sharing): "none" | "association" | "global" {
  return s.childAssociations && s.clubs ? "global" : s.clubs ? "association" : "none";
}

/** Short label for lists and badges. */
export function describeSharing(s: Sharing): string {
  if (s.childAssociations && s.clubs) return "Global: all associations and clubs below";
  if (s.clubs) return "Shared with all clubs below";
  if (s.childAssociations) return "Shared with all associations below";
  return "Only this organisation";
}

/** The association and every association above it (nearest first). Stops on a loop. */
export async function associationChain(db: Db, associationId: string | null | undefined): Promise<string[]> {
  const chain: string[] = [];
  let cur = associationId ? String(associationId) : "";
  while (cur && !chain.includes(cur) && chain.length < 12) {
    chain.push(cur);
    const a = await db.collection("associations").findOne({ $or: [{ associationId: cur }, { id: cur }] }, { projection: { parentAssociationId: 1 } });
    cur = a?.parentAssociationId ? String(a.parentAssociationId) : "";
  }
  return chain;
}

/** The association chain above a club (by id or slug). */
export async function clubChain(db: Db, clubKeys: string[]): Promise<string[]> {
  if (!clubKeys.length) return [];
  const club = await db.collection("clubs").findOne({ $or: [{ id: { $in: clubKeys } }, { slug: { $in: clubKeys } }] }, { projection: { parentAssociationId: 1, associationId: 1 } });
  return associationChain(db, (club?.parentAssociationId as string) || (club?.associationId as string) || null);
}

export interface OwnerFields { type: string; id: string }

/**
 * Documents owned by an association above, and shared down to this kind of organisation.
 * `chain` is the associations above the viewer (nearest first); for a club that is its whole chain, for an association
 * it excludes itself.
 */
export function sharedDownConditions(chain: string[], to: "association" | "club", fields: OwnerFields, opts: { legacyNearest?: boolean } = {}): Cond[] {
  if (!chain.length) return [];
  const flag = to === "club" ? "sharing.clubs" : "sharing.childAssociations";
  const own: Cond = { [fields.type]: "association", [fields.id]: { $in: chain } };
  const out: Cond[] = [{ ...own, [flag]: true }];
  // Documents saved before `sharing` existed
  out.push({ ...own, sharing: { $exists: false }, calendarPropagation: "global" });
  if (to === "club") out.push({ [fields.type]: "association", [fields.id]: opts.legacyNearest === false ? { $in: chain } : chain[0], sharing: { $exists: false }, calendarPropagation: { $in: ["association", "club"] } });
  return out;
}

/**
 * What an association above has shared down to this person: for someone in a club, what is shared with clubs; for someone
 * who acts only at association level, what is shared with associations. `fields` names the owner type/id columns.
 */
export async function sharedToPerson(db: Db, p: { clubKeys: string[]; associationId?: string | null }, fields: OwnerFields): Promise<Cond[]> {
  if (p.clubKeys.length) return sharedDownConditions(await clubChain(db, p.clubKeys), "club", fields);
  if (p.associationId) return sharedDownConditions((await associationChain(db, p.associationId)).slice(1), "association", fields);
  return [];
}
