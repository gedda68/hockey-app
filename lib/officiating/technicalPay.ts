// lib/officiating/technicalPay.ts — what a technical official is paid for a match: a rate for each role at each level,
// the level coming from their verified, in-date technical credential, never above what they hold (as for umpires).
export interface TechRate { roleKey: string; qualificationTier: string; amountCents: number; currency?: string }
export const TECH_PAY_COL = "association_technical_pay_schedules";
export const ANY_TIER = "any";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** The rate for a role at a tier; a row for tier "any" covers people without a matching level. */
export function techRateFor(rates: TechRate[], roleKey: string, tier: string): TechRate | null {
  return rates.find((r) => r.roleKey === roleKey && norm(r.qualificationTier) === norm(tier)) ?? rates.find((r) => r.roleKey === roleKey && norm(r.qualificationTier) === ANY_TIER) ?? null;
}

/** Cleans a submitted rate list. */
export function validTechRates(raw: unknown, roleKeys: string[]): { ok: true; value: TechRate[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "Send a list of rates." };
  if (raw.length > 300) return { ok: false, error: "Keep the list to 300 rates or fewer." };
  const out: TechRate[] = [];
  for (const r of raw) {
    const o = (r ?? {}) as Record<string, unknown>;
    const roleKey = String(o.roleKey ?? ""), tier = String(o.qualificationTier ?? "").trim(), cents = Number(o.amountCents);
    if (!roleKeys.includes(roleKey)) return { ok: false, error: `"${roleKey}" is not one of this association's technical roles.` };
    if (!tier) return { ok: false, error: "Each rate needs a level (or \"any\")." };
    if (!Number.isInteger(cents) || cents < 0 || cents > 100_000_00) return { ok: false, error: "Amounts must be whole cents from 0 up." };
    if (out.some((x) => x.roleKey === roleKey && norm(x.qualificationTier) === norm(tier))) return { ok: false, error: "A role can only have one rate for each level." };
    out.push({ roleKey, qualificationTier: tier, amountCents: cents, currency: String(o.currency ?? "AUD").toUpperCase().slice(0, 3) || "AUD" });
  }
  return { ok: true, value: out };
}
