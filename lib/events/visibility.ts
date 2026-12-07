// lib/events/visibility.ts
// Who sees which events. A club's own events stay with that club. An association's event can be shared, separately, with
// every association below it and/or every club below it (both = global); see lib/sharing/reach.ts.
import { associationChain, cleanSharing, clubChain, legacyPropagation, NO_SHARING, sharedDownConditions, sharingOf, type Cond, type Sharing } from "@/lib/sharing/reach";

export { associationChain, clubChain };
export type { Cond };

const EVENT_OWNER = { type: "organization.type", id: "organization.id" };

/** What a club's events page lists: its own events plus what is shared down to clubs. Never another club's events. */
export function clubEventConditions(clubKeys: string[], chain: string[]): Cond[] {
  return [
    { "organization.id": { $in: clubKeys }, "organization.type": { $in: ["club", "team"] } },
    { "organization.clubId": { $in: clubKeys } },
    // other things that point at this club (an association fixture, say) but never a different club's own event
    { "references.clubId": { $in: clubKeys }, "organization.type": { $ne: "club" } },
    ...sharedDownConditions(chain, "club", EVENT_OWNER),
  ];
}

/** What an association's events page lists: its own, those that name it, and what is shared down to associations. */
export function associationEventConditions(associationId: string, chainAbove: string[]): Cond[] {
  return [
    { "organization.type": "association", "organization.id": associationId },
    { "references.associationId": associationId, "organization.type": { $ne: "club" } },
    ...sharedDownConditions(chainAbove, "association", EVENT_OWNER),
  ];
}

/** Events shared down from above to a club (for pages that show them in their own list). */
export function inheritedToClub(chain: string[]): Cond[] { return sharedDownConditions(chain, "club", EVENT_OWNER); }

/** The stored `sharing` and the older single setting for an event being saved. Clubs and teams can't share sideways or up. */
export function eventSharingFields(orgType: unknown, body: { sharing?: unknown; calendarPropagation?: unknown }): { sharing: Sharing; calendarPropagation: string } {
  if (orgType !== "association") {
    const v = typeof body.calendarPropagation === "string" ? body.calendarPropagation : "none";
    return { sharing: NO_SHARING, calendarPropagation: v === "global" || v === "association" ? "none" : v };
  }
  // The form sends `sharing`; an older client may still send the single setting.
  const sharing = body.sharing !== undefined ? cleanSharing("association", body.sharing) : sharingOf({ calendarPropagation: String(body.calendarPropagation ?? "none") });
  return { sharing, calendarPropagation: legacyPropagation(sharing) };
}
