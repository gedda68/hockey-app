// lib/brand/logoCandidates.ts
// Client-safe list of logo URLs to try, in order, for an association or a club.

export const LOGO_EXTENSIONS = ["png", "jpg", "jpeg", "svg", "webp", "gif"] as const;

function withExtensions(folder: string, key: string): string[] {
  const k = encodeURIComponent(key);
  return LOGO_EXTENSIONS.map((e) => `${folder}/${k}.${e}`);
}

/** The saved logo (if any), then public/icons/associations/<id>.<ext> in every supported format. */
export function associationLogoUrls(id: string, saved?: string | null): string[] {
  return [...(saved?.trim() ? [saved.trim()] : []), ...withExtensions("/icons/associations", id)];
}

/** The saved logo (if any), then public/icons/clubs/<SHORT>.<ext> (and by id) in every supported format. */
export function clubLogoUrls(keys: Array<string | undefined>, saved?: string | null): string[] {
  const ks = Array.from(new Set(keys.filter((k): k is string => !!k?.trim()).flatMap((k) => [k.trim().toUpperCase(), k.trim()])));
  return [...(saved?.trim() ? [saved.trim()] : []), ...ks.flatMap((k) => withExtensions("/icons/clubs", k))];
}
