// lib/events/visibility.ts
// Who sees which events.
//   • A club's own events belong to that club only: no other club or association lists them.
//   • An association event marked "global" (calendarPropagation = "global") is listed on the events pages of every
//     association and club below it, however many levels down.
//   • "association" / "club" propagation (older setting) still reaches the association's own clubs.
import type { Db } from "mongodb";

export type Cond = Record<string, unknown>;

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

/** Events from the associations above that are shared down: global ones at any level, older propagation one level. */
export function inheritedConditions(chain: string[], opts: { includeNearestPropagated: boolean }): Cond[] {
  if (!chain.length) return [];
  const out: Cond[] = [{ "organization.type": "association", "organization.id": { $in: chain }, calendarPropagation: "global" }];
  if (opts.includeNearestPropagated) {
    out.push({ "organization.type": "association", "organization.id": chain[0], calendarPropagation: { $in: ["association", "club"] } });
    out.push({ "references.associationId": chain[0], "organization.type": { $ne: "club" }, calendarPropagation: { $in: ["global", "association", "club"] } });
  }
  return out;
}

/** What a club's events page lists: its own events plus what is shared down to it. Never another club's events. */
export function clubEventConditions(clubKeys: string[], chain: string[]): Cond[] {
  return [
    { "organization.id": { $in: clubKeys }, "organization.type": { $in: ["club", "team"] } },
    { "organization.clubId": { $in: clubKeys } },
    // other things that point at this club (an association fixture, say) but never a different club's own event
    { "references.clubId": { $in: clubKeys }, "organization.type": { $ne: "club" } },
    ...inheritedConditions(chain, { includeNearestPropagated: true }),
  ];
}

/** What an association's events page lists: its own, those that name it, and what is shared down from above. */
export function associationEventConditions(associationId: string, chainAbove: string[]): Cond[] {
  return [
    { "organization.type": "association", "organization.id": associationId },
    { "references.associationId": associationId, "organization.type": { $ne: "club" } },
    ...inheritedConditions(chainAbove, { includeNearestPropagated: true }),
  ];
}

/** Only an association can share an event up or across: a club's event can't be made global or association-wide. */
export function allowedPropagation(orgType: unknown, requested: unknown): string {
  const v = typeof requested === "string" ? requested : "none";
  if ((orgType === "club" || orgType === "team") && (v === "global" || v === "association")) return "none";
  return v;
}
