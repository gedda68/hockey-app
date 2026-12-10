// lib/search/scope.ts — where a header search looks. It stays inside the club or association the person is on;
// only the "Everywhere" choice looks beyond it.
export type SearchScope = { kind: "club" | "assoc"; key: string } | null;

/** The club or association named by the page the person is on (`/clubs/chc/...`, `/associations/bha/...`). */
export function scopeFromPath(pathname: string): SearchScope {
  const m = /^\/(clubs|associations)\/([a-z0-9][a-z0-9-]{0,79})(?:\/|$)/i.exec(pathname);
  return m ? { kind: m[1].toLowerCase() === "clubs" ? "club" : "assoc", key: m[2] } : null;
}

/** The scope carried in a search page's own address (`?club=` or `?assoc=`). */
export function scopeFromQuery(sp: { get(k: string): string | null }): SearchScope {
  const club = (sp.get("club") ?? "").trim(), assoc = (sp.get("assoc") ?? "").trim();
  return club ? { kind: "club", key: club.slice(0, 80) } : assoc ? { kind: "assoc", key: assoc.slice(0, 80) } : null;
}

/** Where a submitted search goes. */
export function searchTarget(q: string, o: { scope: SearchScope; everywhere: boolean; fallbackAction: string }): string {
  const text = encodeURIComponent(q);
  if (o.everywhere) return `/search?q=${text}&all=1`;
  if (o.scope?.kind === "club") return `/clubs/${encodeURIComponent(o.scope.key)}/search?q=${text}`;
  if (o.scope?.kind === "assoc") return `/search?q=${text}&assoc=${encodeURIComponent(o.scope.key)}`;
  return `${o.fallbackAction}?q=${text}`;
}
