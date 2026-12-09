// lib/officiating/umpireMatchPayment.ts
// Resolve tiered umpire match fees from qualification + match level.

import type { UmpirePaymentRateCell } from "@/lib/db/schemas/umpireMatchPayment.schema";

function normKey(s: string): string {
  return s.trim().toLowerCase();
}

export function lookupUmpireMatchPaymentCents(
  rates: UmpirePaymentRateCell[],
  qualificationTier: string,
  matchLevel: string,
): { amountCents: number; currency: string; matchedCell: UmpirePaymentRateCell } | null {
  const q = normKey(qualificationTier);
  const m = normKey(matchLevel);
  for (const cell of rates) {
    if (normKey(cell.qualificationTier) === q && normKey(cell.matchLevel) === m) {
      return {
        amountCents: cell.amountCents,
        currency: cell.currency ?? "AUD",
        matchedCell: cell,
      };
    }
  }
  return null;
}

export type PaymentLoadings = {
  guestLoadingPercent?: number;
  guestFlatFeeCents?: number;
  finalsLoadingPercent?: number;
};

const FINALS_RE = /final/i;
const REGULAR_LEVELS = ["league", "regular", "standard", "season"];

/**
 * The fee for one umpire at one match. A finals fee in the rate matrix wins; otherwise the regular fee is
 * raised by the finals loading. A guest umpire (from another association) then gets the guest percentage and
 * flat fee on top. Everything is whole cents, rounded to the nearest cent.
 */
export function priceUmpireForMatch(opts: {
  rates: UmpirePaymentRateCell[];
  qualificationTier: string;
  matchLevel: string;
  guest?: boolean;
  loadings?: PaymentLoadings;
}): { amountCents: number; baseAmountCents: number; currency: string; guestCents: number; finalsCents: number } | null {
  const { rates, qualificationTier, matchLevel, guest = false, loadings = {} } = opts;
  let hit = lookupUmpireMatchPaymentCents(rates, qualificationTier, matchLevel);
  let finalsCents = 0;
  if (!hit && FINALS_RE.test(matchLevel)) {
    for (const lvl of REGULAR_LEVELS) {
      const reg = lookupUmpireMatchPaymentCents(rates, qualificationTier, lvl);
      if (reg) { hit = reg; finalsCents = Math.round((reg.amountCents * (loadings.finalsLoadingPercent ?? 0)) / 100); break; }
    }
  }
  if (!hit) return null;
  const baseAmountCents = hit.amountCents + finalsCents;
  const guestCents = guest ? Math.round((baseAmountCents * (loadings.guestLoadingPercent ?? 0)) / 100) + (loadings.guestFlatFeeCents ?? 0) : 0;
  return { amountCents: baseAmountCents + guestCents, baseAmountCents, currency: hit.currency ?? "AUD", guestCents, finalsCents };
}

export type UmpirePaymentPreviewLine = {
  umpireId: string;
  umpireType?: string;
  qualificationTier: string;
  matchLevel: string;
  amountCents: number | null;
  currency: string;
  missingRate: boolean;
  /** From another association. */
  guest?: boolean;
  /** Fee before guest and finals loading. */
  baseAmountCents?: number | null;
};

export function previewUmpirePaymentsForFixture(opts: {
  rates: UmpirePaymentRateCell[];
  defaultCurrency: string;
  matchLevel: string;
  umpires: Array<{
    umpireId: string;
    umpireType?: string;
    qualificationTier?: string | null;
  }>;
  /** Used when slot has no qualificationTier (e.g. legacy data). */
  defaultQualificationTier: string;
  /** Umpire ids that belong to another association. */
  guestUmpireIds?: ReadonlySet<string>;
  loadings?: PaymentLoadings;
}): UmpirePaymentPreviewLine[] {
  const { rates, defaultCurrency, matchLevel, umpires, defaultQualificationTier, guestUmpireIds, loadings } = opts;
  return umpires.map((u) => {
    const tier = (u.qualificationTier?.trim() || defaultQualificationTier).trim();
    const guest = guestUmpireIds?.has(u.umpireId) ?? false;
    const price = priceUmpireForMatch({ rates, qualificationTier: tier, matchLevel, guest, loadings });
    return {
      umpireId: u.umpireId,
      umpireType: u.umpireType,
      qualificationTier: tier,
      matchLevel,
      amountCents: price?.amountCents ?? null,
      baseAmountCents: price?.baseAmountCents ?? null,
      guest,
      currency: price?.currency ?? defaultCurrency,
      missingRate: price == null,
    };
  });
}
