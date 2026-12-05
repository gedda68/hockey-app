// lib/public/clubSiteMenu.ts
// Pure (client-safe) part: menu keys, names, ordering and validation. Loaders live in clubSiteContent.ts.
//
// What a club admin controls on the public club site: the header image, the names (and visibility) of the menu items,
// editable page content (built-in pages and extra "custom" pages that add a menu item) and sponsors.
// Stored on the club document (`site`) and in `club_site_pages`.


export const MENU_KEYS = ["home", "news", "mens", "womens", "fixtures", "events", "info", "shop", "join", "contact", "login"] as const;
export type MenuKey = (typeof MENU_KEYS)[number];

export const DEFAULT_MENU_LABELS: Record<MenuKey, string> = {
  home: "Home", news: "News", mens: "Mens", womens: "Womens", fixtures: "Fixtures", events: "Events",
  info: "Info", shop: "Shop", join: "Join", contact: "Contact", login: "Club login",
};
/** These can be renamed but never hidden: people must always be able to get home and sign in. */
export const ALWAYS_SHOWN: MenuKey[] = ["home", "login"];

/** Built-in pages whose content the club can write (shown above or in place of the default content). */
export const EDITABLE_BUILTIN_PAGES = ["home", "mens", "womens", "info", "shop"] as const;
export type EditableBuiltin = (typeof EDITABLE_BUILTIN_PAGES)[number];

export interface ClubSiteConfig {
  headerImageUrl?: string;
  menu: Partial<Record<MenuKey, { label?: string; hidden?: boolean }>>;
}
export interface CustomPageLink { slug: string; menuLabel: string; order: number }
export interface NavItem { key: MenuKey | "custom"; label: string; href: string }

export const MAX_LABEL = 24;

export function cleanLabel(v: unknown, fallback = ""): string {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MAX_LABEL) : "";
  return s || fallback;
}

export function normalizeSiteConfig(raw: unknown): ClubSiteConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const menuIn = (r.menu && typeof r.menu === "object" ? r.menu : {}) as Record<string, { label?: unknown; hidden?: unknown }>;
  const menu: ClubSiteConfig["menu"] = {};
  for (const k of MENU_KEYS) {
    const m = menuIn[k];
    if (!m) continue;
    const label = cleanLabel(m.label);
    const hidden = m.hidden === true && !ALWAYS_SHOWN.includes(k);
    if (label || hidden) menu[k] = { ...(label ? { label } : {}), ...(hidden ? { hidden } : {}) };
  }
  const img = typeof r.headerImageUrl === "string" ? r.headerImageUrl.trim() : "";
  return { ...(/^(\/|https:\/\/)/.test(img) ? { headerImageUrl: img } : {}), menu };
}

export function slugify(title: string): string {
  return title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "page";
}

/** The menu in its fixed order, with the club's own names, hidden items removed, and custom pages after Shop. */
export function resolveNav(
  config: ClubSiteConfig,
  custom: CustomPageLink[],
  routeSlug: string,
  clubId: string,
): NavItem[] {
  const base = `/clubs/${routeSlug}`;
  const hrefs: Record<MenuKey, string> = {
    home: base, news: "/news", mens: `${base}/mens`, womens: `${base}/womens`,
    fixtures: `/competitions/matches?clubId=${encodeURIComponent(clubId || routeSlug)}`, events: "/competitions/events",
    info: `${base}/info`, shop: `${base}/shop`, join: `${base}/register`, contact: `${base}/contact`, login: "/login",
  };
  const items: NavItem[] = [];
  for (const key of MENU_KEYS) {
    const m = config.menu[key];
    if (m?.hidden && !ALWAYS_SHOWN.includes(key)) continue;
    items.push({ key, label: m?.label || DEFAULT_MENU_LABELS[key], href: hrefs[key] });
    if (key === "shop") {
      for (const p of [...custom].sort((a, b) => a.order - b.order || a.menuLabel.localeCompare(b.menuLabel)))
        items.push({ key: "custom", label: p.menuLabel, href: `${base}/p/${p.slug}` });
    }
  }
  return items;
}


/** Extra content on a page, shown by a small centred button under the heading (e.g. "History" on the Home page). */
export interface PageSection { id: string; label: string; /** Heading shown in the banner while this button is chosen ("" = the page's usual heading). */ heading: string; html: string }
export const MAX_SECTIONS = 8;

/** Banner heading override for a page ("" = use the default). */
export function cleanHeading(v: unknown): string { return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 80) : ""; }

/** Name of the main button ("" = the page's usual name, e.g. Home). */
export function cleanMainLabel(v: unknown): string { return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 30) : ""; }

/** Keep only well-formed sections: a short label, an id, and html (sanitised by the server before it is stored). */
export function cleanSections(raw: unknown, sanitize: (html: string) => string = (h) => h): PageSection[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PageSection[] = [];
  for (const r of raw.slice(0, MAX_SECTIONS)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const label = cleanLabel(o.label);
    if (!label) continue;
    let id = typeof o.id === "string" && /^[a-z0-9-]{1,40}$/.test(o.id) ? o.id : slugify(label);
    for (let i = 2; seen.has(id); i++) id = `${slugify(label)}-${i}`;
    seen.add(id);
    out.push({ id, label, heading: typeof o.heading === "string" ? o.heading.trim().slice(0, 80) : "", html: sanitize(typeof o.html === "string" ? o.html.slice(0, 200_000) : "") });
  }
  return out;
}
