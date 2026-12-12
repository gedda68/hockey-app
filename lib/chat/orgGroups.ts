// Committee and association chats, worked out from the roles people hold.
//
//  - Committee chat of an organisation (a club or an association): everyone who holds an executive position there
//    (Committee, Governance / Board). They are all administrators: a committee is small and trusted, and that keeps the
//    chat from ever being without one.
//  - Association chat "Clubs and committee": the association's own committee plus each affiliated club's committee.
//    The association's committee are its administrators.
//  Adults only. Pure over the people's holdings and the organisations' details.

import { getOrgRole } from "@/lib/access/matrix";
import { EXECUTIVE_CATEGORIES } from "@/lib/meetings/meetings";
import type { Wanted } from "@/lib/chat/groups";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type OrgInfo = { orgType: "club" | "association"; id: string; name: string; associationId: string };

const live = (h: Doc, now: Date) => (!h.status || h.status === "active") && !(h.expiresAt && new Date(String(h.expiresAt)) <= now);

export function orgChatsFromHoldings(holdings: Doc[], orgs: Map<string, OrgInfo>, now: Date = new Date()): Wanted[] {
  const out = new Map<string, Wanted>();
  for (const h of holdings) {
    const org = orgs.get(String(h.orgId));
    if (!org || !live(h, now)) continue;
    const role = getOrgRole(org.orgType, org.id, String(h.roleKey));
    if (!role || !EXECUTIVE_CATEGORIES.has(role.category)) continue;
    const base = { kind: "committee" as const, season: "", hasStaff: true };
    out.set(`committee:${org.id}`, { ...base, groupId: `committee:${org.id}`, name: `${org.name} · Committee`, clubId: org.orgType === "club" ? org.id : "", associationId: org.orgType === "association" ? org.id : org.associationId, role: "moderator" });
    const assocId = org.orgType === "association" ? org.id : org.associationId;
    if (assocId) {
      const assoc = orgs.get(assocId);
      const own = org.orgType === "association";
      out.set(`association:${assocId}`, {
        ...base, kind: "association", groupId: `association:${assocId}`, name: `${assoc?.name ?? "Association"} · Clubs and committee`,
        clubId: "", associationId: assocId, role: own ? "moderator" : out.get(`association:${assocId}`)?.role ?? "member",
      });
    }
  }
  return [...out.values()];
}
