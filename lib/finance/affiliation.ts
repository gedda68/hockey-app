// lib/finance/affiliation.ts — the yearly affiliation fee a club pays its association, worked out per member.
// Pure rules, no database: fee by age group, the 30 June due date, the late surcharge and the reminder dates.
//
//   junior  = under 18 on 31 December of the year    senior = 18 to 60    masters = over 60 (age as at 31 December)
//   fee     = juniors x junior fee + seniors x senior fee + masters x masters fee   (e.g. 100 x $10 + 100 x $20 + 100 x $15 = $4,500)
//   late    = 5% on top from the day after the due date, 10% on top once it is more than 7 days late (not 5% plus 10%)
//   reminders go out 30 days and 7 days before the due date, and 7 days after it.

export type AgeGroup = "junior" | "senior" | "masters";
export interface AffiliationFees { juniorCents: number; seniorCents: number; mastersCents: number }
export interface GroupCounts { junior: number; senior: number; masters: number; /** counted as seniors because no date of birth is held */ unknownAge: number }

export const DUE_MONTH_DAY = "06-30";
export const LATE_GRACE_DAYS = 7;
export const LATE_PCT_WITHIN_GRACE = 5;
export const LATE_PCT_AFTER_GRACE = 10;
/** Days from the due date: negative is before it. */
export const REMINDER_OFFSETS = [-30, -7, 7] as const;
const DAY = 86_400_000;

export const dueDateFor = (year: number): string => `${year}-${DUE_MONTH_DAY}`;
/** The day ages are worked out on: the last day of the calendar year the fee is for. */
export const ageDateFor = (year: number): string => `${year}-12-31`;
export const daysBetween = (fromDay: string, toDay: string): number => Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / DAY);

/** Age group on the given day (the end of the fee year). No usable date of birth counts as senior (and is reported as unknown). */
export function ageGroupOf(dateOfBirth: unknown, asAtDay: string): { group: AgeGroup; unknown: boolean } {
  const t = typeof dateOfBirth === "string" || dateOfBirth instanceof Date ? new Date(dateOfBirth as string) : null;
  if (!t || Number.isNaN(t.getTime())) return { group: "senior", unknown: true };
  const at = new Date(`${asAtDay}T00:00:00Z`);
  let age = at.getUTCFullYear() - t.getUTCFullYear();
  if (at.getUTCMonth() < t.getUTCMonth() || (at.getUTCMonth() === t.getUTCMonth() && at.getUTCDate() < t.getUTCDate())) age--;
  if (age < 0 || age > 120) return { group: "senior", unknown: true };
  return { group: age < 18 ? "junior" : age > 60 ? "masters" : "senior", unknown: false };
}

export const emptyCounts = (): GroupCounts => ({ junior: 0, senior: 0, masters: 0, unknownAge: 0 });

export function baseFeeCents(c: Pick<GroupCounts, "junior" | "senior" | "masters">, f: AffiliationFees): number {
  return c.junior * f.juniorCents + c.senior * f.seniorCents + c.masters * f.mastersCents;
}

/** Surcharge percentage that applies when it is paid (or checked) on `day`. */
export function latePct(dueDay: string, day: string): number {
  const late = daysBetween(dueDay, day);
  if (late <= 0) return 0;
  return late <= LATE_GRACE_DAYS ? LATE_PCT_WITHIN_GRACE : LATE_PCT_AFTER_GRACE;
}
export function amountDueCents(baseCents: number, dueDay: string, day: string): { amountCents: number; pct: number; surchargeCents: number } {
  const pct = latePct(dueDay, day);
  const surchargeCents = Math.round((baseCents * pct) / 100);
  return { amountCents: baseCents + surchargeCents, pct, surchargeCents };
}

/** Which reminder (1 to 3) should go out now, or null. A missed one is skipped in favour of the latest that applies. */
export function reminderStage(dueDay: string, today: string, sent: number): number | null {
  const rel = daysBetween(dueDay, today); // days past the due date (negative before it)
  let stage: number | null = null;
  REMINDER_OFFSETS.forEach((off, i) => { if (rel >= off && i + 1 > sent) stage = i + 1; });
  return stage;
}

export function cleanFees(raw: unknown): AffiliationFees | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const f = [o.juniorCents, o.seniorCents, o.mastersCents].map((v) => Number(v));
  if (f.some((n) => !Number.isInteger(n) || n < 0 || n > 10_000_000)) return null;
  return { juniorCents: f[0], seniorCents: f[1], mastersCents: f[2] };
}
