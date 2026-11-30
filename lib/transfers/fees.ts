// lib/transfers/fees.ts — fees a player still owes, which must be settled before a transfer is approved.
import type { Db } from "mongodb";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const UNPAID = ["pending", "failed"];

/** Unpaid payments for the player that belong to any of these clubs or associations. Pure. */
export function owingTo(payments: Doc[], creditors: Set<string>): { cents: number; to: string[] } {
  let cents = 0;
  const to = new Set<string>();
  for (const p of payments) {
    if (!UNPAID.includes(String(p.status))) continue;
    const ids = [p.clubId, p.associationId, ...((p.lineItems ?? []) as Doc[]).flatMap((l) => [l.clubId, l.associationId])].filter(Boolean).map(String);
    const hit = ids.find((id) => creditors.has(id));
    if (!hit) continue;
    cents += Number.isFinite(p.amountCents) ? Number(p.amountCents) : Math.round(Number(p.amount ?? 0) * 100);
    to.add(hit);
  }
  return { cents, to: [...to] };
}

/** What the player owes the old club and the associations involved. */
export async function playerOwing(db: Db, memberId: string, creditorIds: string[]): Promise<{ cents: number; to: string[] }> {
  const payments = (await db.collection("payments").find({ memberId, status: { $in: UNPAID } }).limit(500).toArray()) as Doc[];
  return owingTo(payments, new Set(creditorIds.filter(Boolean)));
}
