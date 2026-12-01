// lib/nominations/options.ts
// What the representative nominations screen offers: the current and coming seasons, and the standard age groups, so
// nominations can be opened before any roster exists. Rosters already created still appear.

export const FUTURE_SEASONS = 3;
export const STANDARD_AGE_GROUPS = ["Under 10", "Under 12", "Under 14", "Under 16", "Under 18", "Open"];

/** Current year and the next few, plus any season that already has rosters, newest first. */
export function seasonOptions(existing: (string | null | undefined)[], now = new Date()): string[] {
  const y = now.getFullYear();
  const all = new Set<string>(Array.from({ length: FUTURE_SEASONS + 1 }, (_, i) => String(y + i)));
  for (const s of existing) if (s && /^\d{4}$/.test(String(s))) all.add(String(s));
  return [...all].sort((a, b) => Number(b) - Number(a));
}

const rank = (g: string) => { const m = g.match(/(\d+)/); return m ? Number(m[1]) : 999; };
/** The standard age groups plus any already used by rosters (such as "Under 13 Boys"), youngest first. */
export function ageGroupOptions(existing: (string | null | undefined)[]): string[] {
  const all = new Set<string>(STANDARD_AGE_GROUPS);
  for (const g of existing) if (g && String(g).trim()) all.add(String(g).trim());
  return [...all].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}
