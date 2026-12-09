// lib/brand/siteNames.ts
// What a site calls itself. Each association can set its own "site header name" (branding.headerTitle); until it
// does, the name below is used for the few that had a familiar short form, then the association's full name.

/** Shown on the apex site when no association or club site is being viewed. Set NEXT_PUBLIC_DEFAULT_SITE_NAME to change. */
export const DEFAULT_SITE_NAME = process.env.NEXT_PUBLIC_DEFAULT_SITE_NAME?.trim() || "Brisbane Hockey Association";

/** Header names used until an association saves its own. */
export const DEFAULT_HEADER_TITLES: Record<string, string> = { bha: "Hockey Brisbane" };

export function headerTitleFor(opts: { associationId?: string; displayName: string; saved?: unknown }): string {
  const saved = typeof opts.saved === "string" ? opts.saved.trim() : "";
  if (saved) return saved.slice(0, 80);
  const dflt = opts.associationId ? DEFAULT_HEADER_TITLES[opts.associationId.toLowerCase()] : undefined;
  return dflt || opts.displayName;
}
