// lib/pool/service.ts — database side of the association player pool.
import type { Db } from "mongodb";
import { randomUUID } from "crypto";
import type { SessionData } from "@/lib/auth/session";
import { userCanAccessAssociationResource } from "@/lib/auth/resourceAccessDb";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { guardianIdsFor, isMinor } from "@/lib/access/guardians";
import { notifyMember } from "@/lib/exemptions/notify";
import { notifyAssociation } from "@/lib/finance/fines";
import { ASSOC_STAFF } from "@/lib/transfers/access";
import { ageEligible, DEFAULT_AGE_GROUPS, message, newPoolId, offerProblem, poolGender, squadStanding, type Actor, type PoolOffer, type Tier } from "@/lib/pool/rules";
import { getEligibilityRange } from "@/types/nominations";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export const POOL = "association_player_pool";
export const strip = (d: Doc) => { const { _id, ...rest } = d; void _id; return rest; };
const fullName = (m: Doc) => `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim();

/** The age groups to offer: the standard ones plus any the association's own tournaments and nomination windows use. */
export async function ageGroupsFor(db: Db, associationId: string): Promise<string[]> {
  const [t, w] = await Promise.all([
    db.collection("rep_tournaments").distinct("ageGroup", { $or: [{ hostId: associationId }, { brandingAssociationId: associationId }] }).catch(() => []),
    db.collection("nomination_windows").distinct("ageGroup", { scopeType: "association", scopeId: associationId }).catch(() => []),
  ]);
  const extra = [...(t as unknown[]), ...(w as unknown[])].map((x) => String(x ?? "").trim()).filter((x) => x && getEligibilityRange(x));
  return [...new Set([...DEFAULT_AGE_GROUPS, ...extra])];
}

/** The association the player belongs to at this tier: the club's own association for the city tier, the state body for state and national. */
export async function associationFor(db: Db, clubId: string, tier: Tier): Promise<{ associationId: string; name: string; level: number } | null> {
  const club = (await db.collection("clubs").findOne({ $or: [{ id: clubId }, { clubId }] })) as Doc | null;
  const pid = String(club?.parentAssociationId ?? "");
  if (!pid) return null;
  const parent = (await db.collection("associations").findOne({ associationId: pid })) as Doc | null;
  if (!parent) return null;
  const level = Number(parent.level ?? 0);
  let target = parent;
  if (tier !== "city" && level > 1) {
    const stateId = String(((parent.hierarchy as string[] | undefined) ?? [])[1] ?? "");
    const state = stateId ? ((await db.collection("associations").findOne({ associationId: stateId })) as Doc | null) : null;
    if (state) target = state;
  }
  return { associationId: String(target.associationId), name: String(target.name ?? target.associationId), level: Number(target.level ?? 0) };
}

export interface OfferBy { userId: string; name?: string; via: PoolOffer["offeredVia"]; autoApprove: boolean }
export async function createOffer(db: Db, i: { memberId: string; ageGroup: string; tier: Tier; seasonYear: string; by: OfferBy }, now = new Date()): Promise<{ ok: true; offer: PoolOffer } | { ok: false; status: number; error: string }> {
  const member = (await db.collection("members").findOne({ memberId: i.memberId })) as Doc | null;
  if (!member) return { ok: false, status: 404, error: "Player not found" };
  const clubId = String(member.membership?.clubId ?? member.clubId ?? "");
  if (!clubId) return { ok: false, status: 400, error: "This player isn't registered with a club" };
  if (!ageEligible(member.personalInfo?.dateOfBirth, i.ageGroup, Number(i.seasonYear))) return { ok: false, status: 400, error: `${fullName(member) || "This player"} isn't the right age for ${i.ageGroup} in ${i.seasonYear}, or has no birth date on record` };
  const gender = poolGender(member.personalInfo?.gender);
  if (!gender) return { ok: false, status: 400, error: "Pools are for men and boys or women and girls. This player's record doesn't show one of those, so ask the club registrar to check it" };
  const assoc = await associationFor(db, clubId, i.tier);
  if (!assoc) return { ok: false, status: 400, error: "Their club isn't under an association that can run a pool" };
  const [noms, wins] = await Promise.all([
    db.collection("rep_nominations").find({ $or: [{ memberId: i.memberId }, { nomineeId: i.memberId }] }, { projection: { windowId: 1, status: 1, isShadow: 1, isReserve: 1, ageGroup: 1, season: 1 } }).limit(200).toArray() as Promise<Doc[]>,
    db.collection("nomination_windows").find({ category: "rep-team", seasonYear: i.seasonYear }, { projection: { windowId: 1, associationLevel: 1, ageGroup: 1, seasonYear: 1 } }).limit(500).toArray() as Promise<Doc[]>,
  ]);
  const problem = offerProblem(i.tier, squadStanding(i.tier, noms as never, wins as never, i.ageGroup, i.seasonYear), i.ageGroup);
  if (problem) return { ok: false, status: 409, error: problem };
  const dupe = await db.collection(POOL).findOne({ memberId: i.memberId, ageGroup: i.ageGroup, tier: i.tier, seasonYear: i.seasonYear, status: { $nin: ["declined", "withdrawn", "recalled", "cancelled"] } });
  if (dupe) return { ok: false, status: 409, error: "They are already in this pool for the season" };
  const club = (await db.collection("clubs").findOne({ $or: [{ id: clubId }, { clubId }] }, { projection: { name: 1 } })) as Doc | null;
  const at = now.toISOString();
  const offer: PoolOffer = {
    poolId: newPoolId(), memberId: i.memberId, memberName: fullName(member), firstName: String(member.personalInfo?.firstName ?? ""), lastInitial: String(member.personalInfo?.lastName ?? "").slice(0, 1).toUpperCase(),
    clubId, clubName: String(club?.name ?? ""), gender,
    ageGroup: i.ageGroup, tier: i.tier, seasonYear: i.seasonYear, associationId: assoc.associationId, associationName: assoc.name, associationLevel: assoc.level,
    offeredBy: i.by.userId, ...(i.by.name ? { offeredByName: i.by.name } : {}), offeredVia: i.by.via, status: i.by.autoApprove ? "in_pool" : "pending_approval",
    steps: [{ action: i.by.autoApprove ? "offered_and_approved" : "offered", by: i.by.userId, ...(i.by.name ? { byName: i.by.name } : {}), at }], createdAt: at, updatedAt: at,
  };
  await db.collection(POOL).insertOne({ ...offer });
  if (offer.status === "pending_approval") await notifyAssociation(db, offer.associationId, { kind: "pool", title: `Player pool offer: ${offer.memberName}`, message: `${offer.memberName} (${offer.clubName}) has been offered for the ${offer.ageGroup} player pool. Approve or decline it in Player pool.`, link: "/admin/player-pool", refId: offer.poolId, now });
  else await notifyMember(db, offer.memberId, { key: `${offer.poolId}:approved`, type: "player-pool", link: "/admin/player-pool", clubId, ...message("approved", offer) });
  return { ok: true, offer };
}

/** Which side of this offer the signed-in person is on. `requesterAssociationId` is the association they say they are acting for. */
export async function actorFor(db: Db, s: SessionData, o: PoolOffer, requesterAssociationId?: string): Promise<Actor> {
  const staff = (ASSOC_STAFF as readonly string[]).includes(s.role);
  const me = await resolveSessionMemberId(db, s);
  const member = (await db.collection("members").findOne({ memberId: o.memberId }, { projection: { memberId: 1, guardians: 1, parents: 1, relationships: 1, personalInfo: 1 } })) as Doc | null;
  const guardians = member ? await guardianIdsFor(db, member) : [];
  const reqId = requesterAssociationId ?? o.request?.associationId;
  const [isOwner, isRequester] = await Promise.all([
    staff ? userCanAccessAssociationResource(s, o.associationId) : false,
    staff && reqId ? userCanAccessAssociationResource(s, reqId) : false,
  ]);
  return { userId: s.userId, name: s.name, isOwner, isRequester: isRequester && reqId !== o.associationId, isPlayerSide: !!me && (isMinor(member?.personalInfo?.dateOfBirth) ? guardians.includes(me) : me === o.memberId), isOfferer: o.offeredBy === s.userId };
}

/** The permission, recorded on the player for the season so selectors and the tournament can see it. */
export async function grantLoan(db: Db, o: PoolOffer, now = new Date()): Promise<void> {
  if (!o.request) return;
  await db.collection("members").updateOne(
    { memberId: o.memberId, "repLoans.poolId": { $ne: o.poolId } },
    { $push: { repLoans: { poolId: o.poolId, associationId: o.request.associationId, associationName: o.request.associationName ?? "", fromAssociationName: o.associationName ?? "", ageGroup: o.ageGroup, tier: o.tier, tournamentId: o.request.tournamentId ?? "", tournamentName: o.request.tournamentName, seasonYear: o.seasonYear, fromAssociationId: o.associationId, grantedAt: now.toISOString() } }, $set: { updatedAt: now.toISOString() } } as never,
  );
}

/** The release fee as a pending payment to the releasing association; the player pays it in My fees. */
export async function createPoolFeePayment(db: Db, o: PoolOffer, feeCents: number, now = new Date()): Promise<string> {
  const paymentId = `PAY-${Date.now().toString(36).toUpperCase()}${randomUUID().slice(0, 4).toUpperCase()}`;
  const description = `Release fee: ${o.memberName} to play ${o.ageGroup} for ${o.request?.associationName ?? "another association"}`;
  await db.collection("payments").insertOne({
    paymentId, memberId: o.memberId, amount: feeCents / 100, amountCents: feeCents, status: "pending", kind: "pool-release-fee", poolId: o.poolId, seasonYear: o.seasonYear,
    associationId: o.associationId, owningAssociationId: o.associationId, lineItems: [{ itemId: "pool-release-fee", description, amount: feeCents / 100, associationId: o.associationId }], description, createdAt: now, updatedAt: now,
  });
  return paymentId;
}

/** A release fee has been paid: grant the permission and tell the player. Safe to run twice. */
export async function completePoolOnPayment(db: Db, paymentIds: string[], now = new Date()): Promise<number> {
  const rows = (await db.collection(POOL).find({ status: "awaiting_payment", feePaymentId: { $in: paymentIds } }).toArray()) as unknown as PoolOffer[];
  let n = 0;
  for (const o of rows) {
    const step = { action: "fee_paid", by: "system", at: now.toISOString() };
    const r = await db.collection(POOL).updateOne({ poolId: o.poolId, status: "awaiting_payment" }, { $set: { status: "loaned", completedAt: now.toISOString(), updatedAt: now.toISOString() }, $push: { steps: step } } as never);
    if (!r.modifiedCount) continue;
    await grantLoan(db, o, now);
    await notifyMember(db, o.memberId, { key: `${o.poolId}:completed`, type: "player-pool", link: "/admin/player-pool", clubId: o.clubId, ...message("completed", o) }).catch(() => undefined);
    if (o.request) await notifyAssociation(db, o.request.associationId, { kind: "pool", title: `${o.memberName} can play for you`, message: `${o.memberName} has agreed and paid the release fee for ${o.request.tournamentName}.`, link: "/admin/player-pool", refId: `${o.poolId}-paid`, now }).catch(() => undefined);
    n++;
  }
  return n;
}

/**
 * Ends a loan: takes the permission off the player and gives the release fee back to them. A fee not yet paid is cancelled.
 * Returns an error (and changes nothing) if the provider refuses the refund.
 */
export async function endLoan(db: Db, o: PoolOffer, by: string, reason: string): Promise<{ ok: true; refundedCents: number } | { ok: false; status: number; error: string }> {
  let refundedCents = 0;
  const { refundPayment } = await import("@/lib/payments/server"); // loaded here: payments/server also imports this file
  if (o.feePaymentId) {
    const p = (await db.collection("payments").findOne({ paymentId: o.feePaymentId })) as Doc | null;
    if (p?.status === "paid" || p?.status === "partially_refunded") {
      const r = await refundPayment(db, o.feePaymentId, { reason: `Player pool: ${reason}`.slice(0, 200), by });
      if (!r.ok) return { ok: false, status: r.status, error: `The release fee could not be refunded: ${r.error}` };
      refundedCents = r.refundedCents;
    } else if (p?.status === "pending") {
      await db.collection("payments").updateOne({ paymentId: o.feePaymentId, status: "pending" }, { $set: { status: "cancelled", updatedAt: new Date() } });
    }
  }
  await db.collection("members").updateOne({ memberId: o.memberId }, { $pull: { repLoans: { poolId: o.poolId } }, $set: { updatedAt: new Date().toISOString() } } as never);
  return { ok: true, refundedCents };
}
