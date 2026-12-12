/**
 * Public-site partners / sponsors (B5) — stored on association `branding.partners`
 * or club `publicPartners` (same shape).
 */

/** What a sponsor sells, when it is age-restricted. Anything else (or nothing) is general. */
export const RESTRICTED_CATEGORIES = ["alcohol", "gambling", "tobacco", "vaping"] as const;
export type PartnerCategory = (typeof RESTRICTED_CATEGORIES)[number];
export const isRestrictedCategory = (c: unknown): c is PartnerCategory => RESTRICTED_CATEGORIES.includes(c as PartnerCategory);

export type PublicSitePartner = {
  name: string;
  url?: string;
  logoUrl?: string;
  /** Age-restricted sponsors are only ever shown to people known to be 18 or over (see lib/sponsors/audience.ts). */
  category?: PartnerCategory;
};

const MAX_PARTNERS = 24;

/**
 * Clean partner rows. The default audience is "public" (anonymous visitors, whose age is unknown, and anyone
 * under 18), so age-restricted sponsors are left out unless the caller asks for audience "adult".
 */
export function normalizePublicPartners(raw: unknown, audience: "public" | "adult" = "public"): PublicSitePartner[] {
  if (!Array.isArray(raw)) return [];
  const out: PublicSitePartner[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    const name = String(o.name ?? "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const url = typeof o.url === "string" ? o.url.trim() : "";
    const logoUrl = typeof o.logoUrl === "string" ? o.logoUrl.trim() : "";
    const category = isRestrictedCategory(o.category) ? o.category : undefined;
    if (category && audience === "public") continue;
    out.push({
      name,
      ...(url ? { url } : {}),
      ...(logoUrl ? { logoUrl } : {}),
      ...(category ? { category } : {}),
    });
    if (out.length >= MAX_PARTNERS) break;
  }
  return out;
}
