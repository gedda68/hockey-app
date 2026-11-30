// lib/transfers/access.ts — which side of a transfer the signed-in person is on.
import type { Db } from "mongodb";
import type { SessionData } from "@/lib/auth/session";
import { userCanAccessAssociationResource, userCanAccessClubResource } from "@/lib/auth/resourceAccessDb";
import { childrenOf, guardianIdsFor } from "@/lib/access/guardians";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import type { Actor, Transfer } from "@/lib/transfers/rules";

export const CLUB_STAFF = ["super-admin", "association-admin", "assoc-registrar", "club-admin", "registrar"] as const;
export const ASSOC_STAFF = ["super-admin", "association-admin", "assoc-registrar"] as const;
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function clubByRef(db: Db, ref: string): Promise<Doc | null> {
  return (await db.collection("clubs").findOne({ $or: [{ id: ref }, { clubId: ref }, { slug: ref }] })) as Doc | null;
}

export async function actorFor(db: Db, s: SessionData, t: Pick<Transfer, "memberId" | "fromClubId" | "toClubId" | "associationId" | "fromAssociationId" | "requestedBy" | "clearanceAssociations">): Promise<Actor> {
  const me = await resolveSessionMemberId(db, s);
  const staff = (list: readonly string[]) => list.includes(s.role);
  const involved = [...new Set([t.associationId, t.fromAssociationId].filter((x): x is string => !!x))];
  const [isSource, isDestination, assocAccess] = await Promise.all([
    staff(CLUB_STAFF) ? userCanAccessClubResource(s, t.fromClubId) : false,
    staff(CLUB_STAFF) ? userCanAccessClubResource(s, t.toClubId) : false,
    Promise.all(involved.map(async (id) => (staff(ASSOC_STAFF) ? ((await userCanAccessAssociationResource(s, id)) ? id : null) : null))),
  ]);
  const mineAssocs = assocAccess.filter((x): x is string => !!x);
  const isAssociation = mineAssocs.length > 0 || (s.role === "super-admin" && involved.length === 0);
  const clearsFor = s.role === "super-admin" ? [...(t.clearanceAssociations ?? [])] : mineAssocs;
  const subject = !!me && me === t.memberId;
  let isRequester = t.requestedBy === s.userId || subject;
  if (!isRequester && me) {
    const kids = (await childrenOf(db, me)).map((k: Doc) => String(k.memberId));
    isRequester = kids.includes(t.memberId);
  }
  return { userId: s.userId, name: s.name, isRequester, isDestination, isSource, isAssociation, isSubject: subject, clearsFor };
}

/** May this person ask for a transfer for this player? The player, a parent or guardian, or staff of either club. */
export async function mayRequest(db: Db, s: SessionData, member: Doc, fromClubId: string, toClubId: string): Promise<boolean> {
  const me = await resolveSessionMemberId(db, s);
  if (me && me === member.memberId) return true;
  if (me && (await guardianIdsFor(db, member)).includes(me)) return true;
  if (!(CLUB_STAFF as readonly string[]).includes(s.role)) return false;
  return (await userCanAccessClubResource(s, fromClubId)) || (await userCanAccessClubResource(s, toClubId));
}
