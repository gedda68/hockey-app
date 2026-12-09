// lib/officiating/autoPayLines.ts — when a match is completed, everyone who worked it gets a pay line at the rate for
// the match level. Safe to run again: a person already on the ledger for that match and duty is never doubled up.
import type { Db } from "mongodb";
import { randomUUID } from "crypto";
import { previewUmpirePaymentsForFixture } from "@/lib/officiating/umpireMatchPayment";
import { resolveTiers } from "@/lib/officiating/payTier";
import { TECH_PAY_COL, techRateFor, type TechRate } from "@/lib/officiating/technicalPay";
import { guestUmpireIds, loadUmpireHomes } from "@/lib/officiating/resolveUmpireDisplay";

type Doc = Record<string, unknown>;
const LINES = "umpire_match_payment_lines";

/** Who is paid for a match: not standby, not declined, and not marked as having missed it. */
export function paidSlots(slots: Doc[]): Doc[] {
  return slots.filter((s) => s?.umpireId && s.isStandby !== true && s.allocationStatus !== "declined" && s.attendance !== "no_show");
}

export async function createPayLinesForFixture(db: Db, fixture: Doc, by: string, defaultTier = "community"): Promise<{ created: number; skipped: number; unpriced: number }> {
  const assoc = String(fixture.owningAssociationId ?? "");
  const fixtureId = String(fixture.fixtureId), seasonCompetitionId = String(fixture.seasonCompetitionId);
  const allSlots = paidSlots(Array.isArray(fixture.umpires) ? (fixture.umpires as Doc[]) : []);
  const slots = allSlots.filter((s) => !s.roleKey);
  const techSlots = allSlots.filter((s) => s.roleKey);
  if (!assoc || !allSlots.length) return { created: 0, skipped: 0, unpriced: 0 };
  const sch = (await db.collection("association_umpire_payment_schedules").findOne({ associationId: assoc })) as Doc | null;
  const matchLevel = typeof fixture.matchLevel === "string" && fixture.matchLevel.trim() ? fixture.matchLevel.trim() : "league";
  const rates = (sch?.rates as { qualificationTier: string }[] | undefined) ?? [];
  const tiers = await resolveTiers(db, assoc, slots.map((u) => ({ umpireId: String(u.umpireId), slotTier: (u.qualificationTier as string | null) ?? null })), [...new Set(rates.map((r) => r.qualificationTier))], defaultTier);
  const sources = new Map<string, string>();
  const umpires = slots.map((u) => {
    const id = String(u.umpireId);
    const t = tiers.get(id) ?? { tier: defaultTier, source: "default" as const };
    sources.set(id, t.source);
    return { umpireId: id, umpireType: String(u.umpireType ?? "official"), qualificationTier: t.tier };
  });
  const homes = await loadUmpireHomes(db, umpires.map((u) => u.umpireId));
  const preview = previewUmpirePaymentsForFixture({
    guestUmpireIds: guestUmpireIds(homes, assoc),
    loadings: { guestLoadingPercent: Number(sch?.guestLoadingPercent ?? 0), guestFlatFeeCents: Number(sch?.guestFlatFeeCents ?? 0), finalsLoadingPercent: Number(sch?.finalsLoadingPercent ?? 0) },
    rates: (sch?.rates as never[]) ?? [], defaultCurrency: String(sch?.defaultCurrency ?? "AUD"), matchLevel, defaultQualificationTier: defaultTier, umpires,
  });
  let created = 0, skipped = 0, unpriced = 0;
  const now = new Date().toISOString();
  const tech = await createTechnicalLines(db, fixture, techSlots, by, defaultTier);
  created += tech.created; skipped += tech.skipped; unpriced += tech.unpriced;
  for (const l of preview) {
    if (l.missingRate || l.amountCents == null) { unpriced++; continue; }
    const umpireType = (l.umpireType ?? "official").trim() || "official";
    if (await db.collection(LINES).findOne({ fixtureId, umpireId: l.umpireId, umpireType }, { projection: { _id: 1 } })) { skipped++; continue; }
    await db.collection(LINES).insertOne({ paymentLineId: randomUUID(), associationId: assoc, seasonCompetitionId, fixtureId, umpireId: l.umpireId, umpireType, qualificationTier: l.qualificationTier, tierSource: sources.get(l.umpireId) ?? "default", matchLevel: l.matchLevel, amountCents: l.amountCents, baseAmountCents: l.baseAmountCents ?? l.amountCents, guest: l.guest ?? false, payeePersonId: homes.get(l.umpireId)?.[0]?.personId ?? l.umpireId, payoutMethod: sch?.payoutMethod === "central" ? "central" : "association", currency: l.currency, status: "pending", auto: true, createdAt: now, createdBy: by });
    created++;
  }
  return { created, skipped, unpriced };
}

/** Technical officials on a match are paid from the technical schedule at the level their technical credential earns. */
export async function createTechnicalLines(db: Db, fixture: Doc, slots: Doc[], by: string, defaultTier = "community"): Promise<{ created: number; skipped: number; unpriced: number }> {
  const out = { created: 0, skipped: 0, unpriced: 0 };
  if (!slots.length) return out;
  const assoc = String(fixture.owningAssociationId ?? ""), fixtureId = String(fixture.fixtureId), seasonCompetitionId = String(fixture.seasonCompetitionId);
  const sch = (await db.collection(TECH_PAY_COL).findOne({ associationId: assoc })) as Doc | null;
  const rates = (sch?.rates as TechRate[] | undefined) ?? [];
  const tiers = await resolveTiers(db, assoc, slots.map((u) => ({ umpireId: String(u.umpireId) })), [...new Set(rates.map((r) => r.qualificationTier))], defaultTier, new Date(), "technical");
  const now = new Date().toISOString();
  for (const u of slots) {
    const id = String(u.umpireId), roleKey = String(u.roleKey), umpireType = String(u.umpireType ?? roleKey);
    const t = tiers.get(id) ?? { tier: defaultTier, source: "default" as const };
    const rate = techRateFor(rates, roleKey, t.tier);
    if (!rate) { out.unpriced++; continue; }
    if (await db.collection(LINES).findOne({ fixtureId, umpireId: id, umpireType }, { projection: { _id: 1 } })) { out.skipped++; continue; }
    await db.collection(LINES).insertOne({ paymentLineId: randomUUID(), associationId: assoc, seasonCompetitionId, fixtureId, umpireId: id, umpireType, roleKey, duty: "technical", qualificationTier: t.tier, tierSource: t.source, matchLevel: String(fixture.matchLevel ?? "league"), amountCents: rate.amountCents, baseAmountCents: rate.amountCents, guest: false, payeePersonId: id, payoutMethod: "association", currency: rate.currency ?? "AUD", status: "pending", auto: true, createdAt: now, createdBy: by });
    out.created++;
  }
  return out;
}
