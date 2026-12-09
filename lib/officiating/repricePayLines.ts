// lib/officiating/repricePayLines.ts — pay lines are priced when a match is completed, at the tier the official held
// then. If a credential is verified or renewed afterwards, lines still waiting for approval can be re-priced to what
// the official holds now: up if they have moved up, and down if a credential has lapsed, since nobody is paid above a
// level they do not currently hold. Approved and paid lines never change, and an amount typed in by hand is left alone.
import type { Db } from "mongodb";
import { previewUmpirePaymentsForFixture } from "@/lib/officiating/umpireMatchPayment";
import { resolveTiers } from "@/lib/officiating/payTier";
import { TECH_PAY_COL, techRateFor, type TechRate } from "@/lib/officiating/technicalPay";
import { guestUmpireIds, loadUmpireHomes } from "@/lib/officiating/resolveUmpireDisplay";

type Doc = Record<string, unknown>;
const LINES = "umpire_match_payment_lines";

export interface RepriceChange { paymentLineId: string; fixtureId: string; umpireId: string; fromTier: string; toTier: string; fromCents: number; toCents: number }
export interface RepriceResult { changes: RepriceChange[]; unchanged: number; skipped: number; applied: boolean }

/** A line is eligible while it is pending, was priced automatically and has not been hand-edited. */
export function eligibleForReprice(l: Doc): boolean {
  return l.status === "pending" && l.auto === true && l.amountManual !== true && typeof l.amountCents === "number";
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
  const DEFAULT_TIER = "community";
  const homes = await loadUmpireHomes(db, ids);
  const guests = guestUmpireIds(homes, associationId);

  const tierCache = new Map<string, { tier: string; source: string }>();
  const techRates = ((await db.collection(TECH_PAY_COL).findOne({ associationId })) as { rates?: TechRate[] } | null)?.rates ?? [];
  for (const l of eligible) {
    const id = String(l.umpireId);
    if (l.duty === "technical") {
      // Technical lines follow the technical schedule and the technical credential, with the same rule: never above what is held.
      const t = (await resolveTiers(db, associationId, [{ umpireId: id }], [...new Set(techRates.map((r) => r.qualificationTier))], DEFAULT_TIER, now, "technical")).get(id) ?? { tier: DEFAULT_TIER, source: "default" };
      const rate = techRateFor(techRates, String(l.roleKey ?? ""), t.tier);
      if (!rate || (t.tier === l.qualificationTier && rate.amountCents === l.amountCents)) { result.unchanged++; continue; }
      const ch: RepriceChange = { paymentLineId: String(l.paymentLineId), fixtureId: String(l.fixtureId), umpireId: id, fromTier: String(l.qualificationTier ?? ""), toTier: t.tier, fromCents: Number(l.amountCents), toCents: rate.amountCents };
      result.changes.push(ch);
      if (opts.apply) {
        await db.collection(LINES).updateOne({ paymentLineId: l.paymentLineId, status: "pending" }, {
          $set: { qualificationTier: t.tier, tierSource: t.source, amountCents: rate.amountCents, baseAmountCents: rate.amountCents, repricedAt: now.toISOString(), repricedBy: opts.by },
          $push: { repriceHistory: { at: now.toISOString(), by: opts.by, fromTier: ch.fromTier, toTier: ch.toTier, fromCents: ch.fromCents, toCents: ch.toCents } } as never,
        });
      }
      continue;
    }
    // A tier the coordinator set on the allocation is still honoured, but only up to what they hold now.
    const slotTier = l.tierSource === "slot" || l.tierSource === "capped" ? String(l.qualificationTier ?? "") || null : null;
    const ck = `${id}|${slotTier ?? ""}`;
    if (!tierCache.has(ck)) tierCache.set(ck, (await resolveTiers(db, associationId, [{ umpireId: id, slotTier }], cardTiers, DEFAULT_TIER, now)).get(id) ?? { tier: DEFAULT_TIER, source: "default" });
    const t = tierCache.get(ck)!;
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
