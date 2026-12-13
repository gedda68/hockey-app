// lib/transfers/secondClub.ts — playing for a second club in one age category (junior, senior or masters) for a season.
// Rule: only if the player has no team in that category at their own club. The releasing club may charge a release fee,
// which the player pays before the permission starts. The permission lasts for the season it was granted in.
import type { Db } from "mongodb";
import { randomUUID } from "crypto";
import { notifyMember } from "@/lib/exemptions/notify";
import { message, type Transfer } from "@/lib/transfers/rules";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The team the player is already on at their own club in this age category, if any. Pure. */
export function divisionConflict(teams: Doc[], memberId: string, ageCategory: string): { teamId: string; name: string } | null {
  for (const t of teams) {
    if (String(t.ageCategory ?? "").toLowerCase() !== ageCategory) continue;
    const on = ((t.roster ?? []) as Doc[]).some((r) => r?.memberId === memberId && (!r.status || r.status === "active"));
    if (on) return { teamId: String(t.teamId), name: String(t.name ?? t.teamName ?? t.teamId) };
  }
  return null;
}

export const seasonYearNow = (now = new Date()): string => String(now.getFullYear());

/** Adds the permission to the player's record, once. */
export async function grantSecondClub(db: Db, t: Transfer, now = new Date()): Promise<void> {
  await db.collection("members").updateOne(
    { memberId: t.memberId, "secondaryClubs.transferId": { $ne: t.transferId } },
    { $push: { secondaryClubs: { clubId: t.toClubId, clubName: t.toClubName ?? "", ageCategory: t.ageCategory ?? "", seasonYear: t.seasonYear ?? seasonYearNow(now), transferId: t.transferId, grantedAt: now.toISOString() } }, $set: { updatedAt: now.toISOString() } } as never,
  );
}

/** The release fee as a pending payment to the releasing club; the player pays it in My fees. */
export async function createReleaseFeePayment(db: Db, t: Transfer, feeCents: number, now = new Date()): Promise<string> {
  const paymentId = `PAY-${Date.now().toString(36).toUpperCase()}${randomUUID().slice(0, 4).toUpperCase()}`;
  const description = `Release fee: ${t.memberName ?? "player"} to play ${t.ageCategory ?? ""} for ${t.toClubName ?? "another club"}`;
  await db.collection("payments").insertOne({
    paymentId, memberId: t.memberId, amount: feeCents / 100, amountCents: feeCents, status: "pending", kind: "release-fee", transferId: t.transferId, seasonYear: t.seasonYear ?? seasonYearNow(now),
    clubId: t.fromClubId, ...(t.fromAssociationId ? { owningAssociationId: t.fromAssociationId } : {}),
    lineItems: [{ itemId: "release-fee", description, amount: feeCents / 100 }], description, createdAt: now, updatedAt: now,
  });
  return paymentId;
}

/** A release fee has been paid: grant the permission and tell the player. Safe to run twice. */
export async function completeSecondClubOnPayment(db: Db, paymentIds: string[], now = new Date()): Promise<number> {
  const rows = (await db.collection("transfers").find({ kind: "second_club", status: "awaiting_payment", feePaymentId: { $in: paymentIds } }).toArray()) as unknown as Transfer[];
  let n = 0;
  for (const t of rows) {
    const step = { action: "fee_paid", by: "system", at: now.toISOString() };
    const r = await db.collection("transfers").updateOne({ transferId: t.transferId, status: "awaiting_payment" }, { $set: { status: "completed", completedAt: now.toISOString(), updatedAt: now.toISOString() }, $push: { steps: step } } as never);
    if (!r.modifiedCount) continue;
    await grantSecondClub(db, t, now);
    await notifyMember(db, t.memberId, { key: `${t.transferId}:completed`, type: "transfer", link: "/admin/transfers", clubId: t.fromClubId, ...message("completed", t) }).catch(() => undefined);
    n++;
  }
  return n;
}

/** Members who may be placed in a team at this club: its own members, and players with a permission for this season. */
export function memberCanPlayForClubFilter(clubId: string, now = new Date()): Doc {
  return { $or: [{ "membership.clubId": clubId }, { clubId }, { secondaryClubs: { $elemMatch: { clubId, seasonYear: { $gte: seasonYearNow(now) } } } }] };
}
