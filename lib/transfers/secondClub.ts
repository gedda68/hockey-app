// lib/transfers/secondClub.ts — playing for a second club in one age category (junior, senior or masters) for a season.
// Rule: only if the player's own club does not offer that division (or grade). The releasing club may charge a release fee,
// which the player pays before the permission starts. The permission lasts for the season it was granted in.
import type { Db } from "mongodb";
import { randomUUID } from "crypto";
import { notifyMember } from "@/lib/exemptions/notify";
import { message, type Transfer } from "@/lib/transfers/rules";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/**
 * The team at the player's own club that already covers this division (and grade, when one is asked for), if any. A player
 * may play for another club in a division only when their own club does not offer it. Inactive and archived teams don't count. Pure.
 */
export function divisionOffered(teams: Doc[], want: { ageCategory: string; division: string; grade?: string }): { teamId: string; name: string } | null {
  for (const t of teams) {
    if (t.status && !["active", "Active"].includes(String(t.status))) continue;
    if (norm(t.ageCategory) !== norm(want.ageCategory)) continue;
    if (norm(t.division?.name ?? t.division ?? t.name) !== norm(want.division)) continue;
    if (want.grade && t.grade && norm(t.grade) !== norm(want.grade)) continue;
    return { teamId: String(t.teamId), name: String(t.name ?? t.teamName ?? t.teamId) };
  }
  return null;
}

/** The divisions (and grades) a club's active teams play in, for choosing which one the player will play. */
export function divisionsOf(teams: Doc[]): { ageCategory: string; division: string; grade: string }[] {
  const seen = new Map<string, { ageCategory: string; division: string; grade: string }>();
  for (const t of teams) {
    if (t.status && !["active", "Active"].includes(String(t.status))) continue;
    const division = String(t.division?.name ?? t.name ?? "").trim();
    if (!division || !t.ageCategory) continue;
    const row = { ageCategory: String(t.ageCategory).toLowerCase(), division, grade: String(t.grade ?? "").trim() };
    seen.set(`${row.ageCategory}|${norm(division)}|${norm(row.grade)}`, row);
  }
  return [...seen.values()].sort((a, b) => a.ageCategory.localeCompare(b.ageCategory) || a.division.localeCompare(b.division));
}

export const seasonYearNow = (now = new Date()): string => String(now.getFullYear());

/** Adds the permission to the player's record, once. */
export async function grantSecondClub(db: Db, t: Transfer, now = new Date()): Promise<void> {
  await db.collection("members").updateOne(
    { memberId: t.memberId, "secondaryClubs.transferId": { $ne: t.transferId } },
    { $push: { secondaryClubs: { clubId: t.toClubId, clubName: t.toClubName ?? "", ageCategory: t.ageCategory ?? "", division: t.division ?? "", grade: t.grade ?? "", seasonYear: t.seasonYear ?? seasonYearNow(now), transferId: t.transferId, grantedAt: now.toISOString() } }, $set: { updatedAt: now.toISOString() } } as never,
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

/** Start of the player's next match for the second club in the division they were allowed to play, if there is one. */
export async function nextSecondClubMatch(db: Db, t: Transfer, now = new Date()): Promise<string | undefined> {
  const teams = (await db.collection("teams").find({ clubId: t.toClubId, "roster.memberId": t.memberId }, { projection: { teamId: 1, ageCategory: 1, division: 1, name: 1, grade: 1 } }).toArray()) as Doc[];
  const ids = teams.filter((x) => norm(x.ageCategory) === norm(t.ageCategory) && norm(x.division?.name ?? x.division ?? x.name) === norm(t.division)).map((x) => String(x.teamId));
  if (!ids.length) return undefined;
  const f = (await db.collection("league_fixtures").find({ $or: [{ homeTeamId: { $in: ids } }, { awayTeamId: { $in: ids } }], scheduledStart: { $gte: now.toISOString() }, status: { $nin: ["cancelled", "postponed"] } }, { projection: { scheduledStart: 1 } }).sort({ scheduledStart: 1 }).limit(1).toArray()) as Doc[];
  return f[0]?.scheduledStart ? String(f[0].scheduledStart) : undefined;
}

/** Ends the permission: off the player's record and out of the second club's teams in that division, and the release fee goes back to the player. */
export async function endSecondClub(db: Db, t: Transfer, by: string, reason: string): Promise<{ ok: true; refundedCents: number } | { ok: false; status: number; error: string }> {
  let refundedCents = 0;
  const { refundPayment } = await import("@/lib/payments/server"); // loaded here: payments/server also imports this file
  if (t.feePaymentId) {
    const p = (await db.collection("payments").findOne({ paymentId: t.feePaymentId })) as Doc | null;
    if (p?.status === "paid" || p?.status === "partially_refunded") {
      const r = await refundPayment(db, t.feePaymentId, { reason: `Second club: ${reason}`.slice(0, 200), by });
      if (!r.ok) return { ok: false, status: r.status, error: `The release fee could not be refunded: ${r.error}` };
      refundedCents = r.refundedCents;
    } else if (p?.status === "pending") await db.collection("payments").updateOne({ paymentId: t.feePaymentId, status: "pending" }, { $set: { status: "cancelled", updatedAt: new Date() } });
  }
  await db.collection("members").updateOne({ memberId: t.memberId }, { $pull: { secondaryClubs: { transferId: t.transferId } }, $set: { updatedAt: new Date().toISOString() } } as never);
  const teams = (await db.collection("teams").find({ clubId: t.toClubId, "roster.memberId": t.memberId }, { projection: { teamId: 1, ageCategory: 1, division: 1, name: 1 } }).toArray()) as Doc[];
  const out = teams.filter((x) => norm(x.ageCategory) === norm(t.ageCategory) && norm(x.division?.name ?? x.division ?? x.name) === norm(t.division)).map((x) => String(x.teamId));
  if (out.length) await db.collection("teams").updateMany({ teamId: { $in: out } }, { $pull: { roster: { memberId: t.memberId } } } as never);
  return { ok: true, refundedCents };
}
