// lib/sponsors/adRules.ts
// An association can keep whole kinds of sponsor off every sponsor bar at and beneath it ("no gambling sponsors
// in our competitions"). This is on top of the age rule, which always applies. Pure helpers; the API loads the data.

import { RESTRICTED_CATEGORIES, type PartnerCategory } from "@/lib/tenant/tenantPartners";

export const CATEGORY_LABELS: Record<PartnerCategory, string> = { alcohol: "Alcohol", gambling: "Gambling and betting", tobacco: "Tobacco", vaping: "Vaping" };

export const cleanBlocked = (raw: unknown): PartnerCategory[] =>
  Array.isArray(raw) ? RESTRICTED_CATEGORIES.filter((c) => raw.includes(c)) : [];

type Assoc = { associationId?: unknown; parentAssociationId?: unknown; adRules?: { blockedCategories?: unknown } };

/** Every category blocked by this association or any association above it. */
export function blockedFor(startId: string | undefined | null, associations: Map<string, Assoc>, maxLevels = 8): Set<PartnerCategory> {
  const out = new Set<PartnerCategory>();
  const seen = new Set<string>();
  let cur = startId ? associations.get(String(startId)) : undefined;
  for (let i = 0; cur && i < maxLevels; i++) {
    const id = String(cur.associationId ?? "");
    if (!id || seen.has(id)) break;
    seen.add(id);
    for (const c of cleanBlocked(cur.adRules?.blockedCategories)) out.add(c);
    cur = cur.parentAssociationId ? associations.get(String(cur.parentAssociationId)) : undefined;
  }
  return out;
}
