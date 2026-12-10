// lib/analytics/siteStats.ts — privacy-safe site statistics for a club's or association's public site.
// Only daily counts are kept: which page, which outbound link, which player profile. Nothing identifies a visitor.
export const SITE_STATS_COLLECTION = "site_stats_daily";
export const SITE_EVENT_KINDS = ["page", "link", "player"] as const;
export type SiteEventKind = (typeof SITE_EVENT_KINDS)[number];

/** A page path with the query and fragment removed, kept short; null when it isn't a site path. */
export function cleanPath(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const p = v.trim().split("#")[0].split("?")[0];
  if (!p.startsWith("/") || p.startsWith("//") || p.length > 160) return null;
  return p.length > 1 ? p.replace(/\/+$/, "") : p;
}

/** An outbound link as host + path (no query, no fragment); null for anything that isn't http(s). */
export function cleanLink(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`.slice(0, 200);
  } catch { return null; }
}

export const cleanLabel = (v: unknown, max = 120): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");
export const cleanMemberId = (v: unknown): string | null => (typeof v === "string" && /^[A-Za-z0-9_-]{3,64}$/.test(v.trim()) ? v.trim() : null);
