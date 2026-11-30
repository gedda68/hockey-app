// lib/competitions/duplicates.ts
// Names that differ only by case, spacing or punctuation are the same competition or division.

/** Lower-case, no punctuation, single spaces: "Premier  League." and "premier league" match. */
export function nameKey(name: unknown): string {
  return String(name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** The first name that appears twice (by `nameKey`), or null. Blank names are ignored. */
export function firstDuplicateName(names: unknown[]): string | null {
  const seen = new Set<string>();
  for (const n of names) {
    const k = nameKey(n);
    if (!k) continue;
    if (seen.has(k)) return String(n).trim();
    seen.add(k);
  }
  return null;
}

/** True when `name` matches (by `nameKey`) one of `existing`. */
export function nameExists(name: unknown, existing: unknown[]): boolean {
  const k = nameKey(name);
  return !!k && existing.some((e) => nameKey(e) === k);
}

/** Names that look like a raw id (imported competitions sometimes carry their id as the name). */
export function looksLikeId(name: unknown): boolean {
  const t = String(name ?? "").trim();
  return /^(comp|scomp|div)-[\w-]{6,}$/i.test(t) || /^[0-9a-f]{24}$/i.test(t);
}
