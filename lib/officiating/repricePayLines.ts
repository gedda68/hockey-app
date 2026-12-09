// lib/officiating/repricePayLines.ts — pay lines are priced when a match is completed, at the tier the official held
// then. If a credential is verified or renewed afterwards, lines still waiting for approval can be re-priced to what
// the official now holds. Approved and paid lines never change, a tier the coordinator set on the slot is respected,
// and an amount someone typed in by hand is left alone.
import type { Db } from "mongodb";
import { previewUmpirePaymentsForFixture } from "@/lib/officiating/umpireMatchPayment";
import { chooseTier, credentialTiers } from "@/lib/officiating/payTier";
import { guestUmpireIds, loadUmpireHomes } from "@/lib/officiating/resolveUmpireDisplay";

type Doc = Record<string, unknown>;
const LINES = "umpire_match_payment_lines";

export interface RepriceChange { paymentLineId: string; fixtureId: string; umpireId: string; fromTier: string; toTier: string; fromCents: number; toCents: number }
export interface RepriceResult { changes: RepriceChange[]; unchanged: number; skipped: number; applied: boolean }

/** A line is eligible while it is pending, was priced automatically, has not been hand-edited and is not pinned to a slot tier. */
export function eligibleForReprice(l: Doc): boolean {
  return l.status === "pending" && l.auto === true && l.amountManual !== true && l.tierSource !== "slot" && typeof l.amountCents === "number";
}

export async function repricePendingLines(db: Db, associationId: string, opts: { apply: boolean; by: string; now?: Date }): Promise<RepriceResult> {
  const now = opts.now ?? new Date();
  const lines = (await db.collection(LINES).find({ associationId, status: "pending" }).limit(2000).toArray()) as Doc[];
  const eligible = lines.filter(eligibleForReprice);
  const result: RepriceResult = { changes: [], unchanged: 0, skipped: lines.length - eligible.length, applied: opts.apply };
  if (!eligible.length) return result;

  const sch = (await db.collection("association_umpire_payment_schedules").findOne({ associationId })) as Doc | null;
  const rates = (sch?.rates as { qualificationTier: string }[] | undefined) ?? [];
  const cardTiers = [...new Set(rates.map((r) => r.qualificationTier))];
  const ids = [...new Set(eligible.map((l) => String(l.umpireId)))];
  const earned = await credentialTiers(db, associationId, ids, cardTiers, now);
  const homes = await loadUmpireHomes(db, ids);
  const guests = guestUmpireIds(homes, associationId);

  for (const l of eligible) {
    const id = String(l.umpireId);
    const t = chooseTier({ slotTier: null, credentialTier: earned.get(id) ?? null, defaultTier: String(l.qualificationTier ?? "community") });
    const [p] = previewUmpirePaymentsForFixture({
      guestUmpireIds: guests,
      loadings: { guestLoadingPercent: Number(sch?.guestLoadingPercent ?? 0), guestFlatFeeCents: Number(sch?.guestFlatFeeCents ?? 0), finalsLoadingPercent: Number(sch?.finalsLoadingPercent ?? 0) },
      rates: (sch?.rates as never[]) ?? [], defaultCurrency: String(sch?.defaultCurrency ?? "AUD"), matchLevel: String(l.matchLevel ?? "league"), defaultQualificationTier: t.tier,
      umpires: [{ umpireId: id, umpireType: String(l.umpireType ?? "official"), qualificationTier: t.tier }],
    });
    if (!p || p.missingRate || p.amountCents == null || (p.qualificationTier === l.qualificationTier && p.amountCents === l.amountCents)) { result.unchanged++; continue; }
    const change: RepriceChange = { paymentLineId: String(l.paymentLineId), fixtureId: String(l.fixtureId), umpireId: id, fromTier: String(l.qualificationTier ?? ""), toTier: p.qualificationTier, fromCents: Number(l.amountCents), toCents: p.amountCents };
    result.changes.push(change);
    if (opts.apply) {
      await db.collection(LINES).updateOne({ paymentLineId: l.paymentLineId, status: "pending" }, {
        $set: { qualificationTier: p.qualificationTier, tierSource: t.source, amountCents: p.amountCents, baseAmountCents: p.baseAmountCents ?? p.amountCents, repricedAt: now.toISOString(), repricedBy: opts.by },
        $push: { repriceHistory: { at: now.toISOString(), by: opts.by, fromTier: change.fromTier, toTier: change.toTier, fromCents: change.fromCents, toCents: change.toCents } } as never,
      });
    }
  }
  return result;
}
