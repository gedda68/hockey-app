// lib/public/clubSiteMenu.ts
// Pure (client-safe) part: menu keys, names, ordering and validation. Loaders live in clubSiteContent.ts.
//
// What a club admin controls on the public club site: the header image, the names (and visibility) of the menu items,
// editable page content (built-in pages and extra "custom" pages that add a menu item) and sponsors.
// Stored on the club document (`site`) and in `club_site_pages`.


/** Whose site this is. Clubs and associations share the same editor and storage. */
export type SiteOwnerType = "club" | "association";

/** The association site's menu: what its public hub offers. Pages and links you add come after Tournaments. */
export const ASSOC_MENU_KEYS = ["home", "news", "events", "competitions", "tournaments", "clubs", "contact", "login"] as const;
export type AssocMenuKey = (typeof ASSOC_MENU_KEYS)[number];
export const ASSOC_DEFAULT_MENU_LABELS: Record<AssocMenuKey, string> = {
  home: "Home", news: "News", events: "Events", competitions: "Competitions", tournaments: "Tournaments", clubs: "Clubs", contact: "Contact", login: "Login",
};
export const ASSOC_ALWAYS_SHOWN: AssocMenuKey[] = ["home", "login"];
/** Built-in association pages whose text the association can write (the rest are listings that fill themselves). */
export const ASSOC_EDITABLE_BUILTIN_PAGES = ["home"] as const;

/** Menu keys, labels and built-in pages for one kind of site. */
export function siteKind(type: SiteOwnerType) {
  return type === "association"
    ? { keys: ASSOC_MENU_KEYS as readonly string[], labels: ASSOC_DEFAULT_MENU_LABELS as Record<string, string>, always: ASSOC_ALWAYS_SHOWN as string[], builtins: ASSOC_EDITABLE_BUILTIN_PAGES as readonly string[] }
    : { keys: MENU_KEYS as readonly string[], labels: DEFAULT_MENU_LABELS as Record<string, string>, always: ALWAYS_SHOWN as string[], builtins: EDITABLE_BUILTIN_PAGES as readonly string[] };
}

export const MENU_KEYS = ["home", "news", "mens", "womens", "fixtures", "events", "info", "shop", "join", "contact", "login"] as const;
export type MenuKey = (typeof MENU_KEYS)[number];

export const DEFAULT_MENU_LABELS: Record<MenuKey, string> = {
  home: "Home", news: "News", mens: "Mens", womens: "Womens", fixtures: "Fixtures", events: "Events",
  info: "Info", shop: "Shop", join: "Join", contact: "Contact", login: "Club login",
};
/** These can be renamed but never hidden: people must always be able to get home and sign in. */
export const ALWAYS_SHOWN: MenuKey[] = ["home", "login"];

/** Built-in pages whose content the club can write (shown above or in place of the default content). */
export const EDITABLE_BUILTIN_PAGES = ["home", "news", "mens", "womens", "fixtures", "events", "info", "shop", "join", "contact"] as const;
export type EditableBuiltin = (typeof EDITABLE_BUILTIN_PAGES)[number];

/** An extra menu item the club adds itself: a link to one of its pages, another site, an email address or a phone number. */
export interface MenuLink { id: string; label: string; url: string; newTab: boolean }
export const MAX_LINKS = 8;

export interface ClubSiteConfig {
  headerImageUrl?: string;
  menu: Partial<Record<MenuKey, { label?: string; hidden?: boolean }>>;
  links?: MenuLink[];
}
/** Where a custom page is listed: in the site menu, or under the hamburger menu at the top right of the header (grouped, e.g. "About"). */
export type PagePlacement = "menu" | "more";
export interface CustomPageLink { slug: string; menuLabel: string; order: number; placement?: PagePlacement; group?: string }
export interface MorePage { label: string; href: string; group: string }
export const cleanPlacement = (v: unknown): PagePlacement => (v === "more" ? "more" : "menu");
export const cleanGroup = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 30) : "");
/** The pages a governing body is usually expected to publish. Created as drafts for the association to fill in. */
export const STANDARD_ABOUT_PAGES = ["Board Members", "Safeguarding & Integrity", "Life Members", "Judiciary", "Annual Reports", "Policies & Governance"] as const;
export const STANDARD_GROUP = "About";
export interface NavItem { key: MenuKey | "custom" | "link"; label: string; href: string; newTab?: boolean }

export const MAX_LABEL = 24;

export function cleanLabel(v: unknown, fallback = ""): string {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MAX_LABEL) : "";
  return s || fallback;
}

/** A safe address for a menu link: a path on this site, https, mailto: or tel: (never javascript: and friends). Returns "" if not usable. */
export function cleanLinkUrl(v: unknown): string {
  const s = typeof v === "string" ? v.trim().slice(0, 500) : "";
  if (/^\/(?!\/)/.test(s) || /^https:\/\/[^\s]+$/i.test(s) || /^mailto:[^\s@]+@[^\s@]+$/i.test(s) || /^tel:[+\d\s()-]{3,}$/i.test(s)) return s;
  if (/^http:\/\/[^\s]+$/i.test(s)) return s.replace(/^http:/i, "https:");
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(s)) return `https://${s}`; // "example.com" -> https://example.com
  return "";
}

export function cleanLinks(raw: unknown): MenuLink[] {
  if (!Array.isArray(raw)) return [];
  const out: MenuLink[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const label = cleanLabel(o.label), url = cleanLinkUrl(o.url);
    if (!label || !url) continue;
    const id = typeof o.id === "string" && /^[\w-]{1,40}$/.test(o.id) && !out.some((x) => x.id === o.id) ? o.id : `link-${out.length + 1}-${Math.random().toString(36).slice(2, 7)}`;
    out.push({ id, label, url, newTab: o.newTab === true || /^https:/i.test(url) && o.newTab !== false });
    if (out.length >= MAX_LINKS) break;
  }
  return out;
}

export function normalizeSiteConfig(raw: unknown, type: SiteOwnerType = "club"): ClubSiteConfig {
  const kind = siteKind(type);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const menuIn = (r.menu && typeof r.menu === "object" ? r.menu : {}) as Record<string, { label?: unknown; hidden?: unknown }>;
  const menu: ClubSiteConfig["menu"] = {};
  for (const k of kind.keys) {
    const m = menuIn[k];
    if (!m) continue;
    const label = cleanLabel(m.label);
    const hidden = m.hidden === true && !kind.always.includes(k);
    if (label || hidden) (menu as Record<string, unknown>)[k] = { ...(label ? { label } : {}), ...(hidden ? { hidden } : {}) };
  }
  const img = typeof r.headerImageUrl === "string" ? r.headerImageUrl.trim() : "";
  const links = cleanLinks(r.links);
  return { ...(/^(\/|https:\/\/)/.test(img) ? { headerImageUrl: img } : {}), menu, ...(links.length ? { links } : {}) };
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
      for (const p of [...custom].filter((c) => c.placement !== "more").sort((a, b) => a.order - b.order || a.menuLabel.localeCompare(b.menuLabel)))
        items.push({ key: "custom", label: p.menuLabel, href: `${base}/p/${p.slug}` });
      for (const l of config.links ?? []) items.push({ key: "link", label: l.label, href: l.url, ...(l.newTab ? { newTab: true } : {}) });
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


/** The association site's menu in order, with its own names, hidden items removed, and added pages and links after Tournaments. */
export function resolveAssocNav(config: ClubSiteConfig, custom: CustomPageLink[], associationId: string): NavItem[] {
  const base = `/associations/${encodeURIComponent(associationId)}`;
  const hrefs: Record<AssocMenuKey, string> = {
    home: base, news: "/news", events: "/competitions/events", competitions: "/competitions", tournaments: "/tournaments",
    clubs: "/clubs", contact: `${base}/contacts`, login: "/login",
  };
  const menu = config.menu as Record<string, { label?: string; hidden?: boolean } | undefined>;
  const items: NavItem[] = [];
  for (const key of ASSOC_MENU_KEYS) {
    const m = menu[key];
    if (m?.hidden && !ASSOC_ALWAYS_SHOWN.includes(key)) continue;
    items.push({ key: key as unknown as NavItem["key"], label: m?.label || ASSOC_DEFAULT_MENU_LABELS[key], href: hrefs[key] });
    if (key === "tournaments") {
      for (const p of [...custom].filter((c) => c.placement !== "more").sort((a, b) => a.order - b.order || a.menuLabel.localeCompare(b.menuLabel)))
        items.push({ key: "custom", label: p.menuLabel, href: `${base}/p/${p.slug}` });
      for (const l of config.links ?? []) items.push({ key: "link", label: l.label, href: l.url, ...(l.newTab ? { newTab: true } : {}) });
    }
  }
  return items;
}

/** The pages listed under the hamburger menu, in order, each with its group heading. */
export function morePagesOf(custom: CustomPageLink[], associationId: string): MorePage[] {
  return [...custom].filter((c) => c.placement === "more")
    .sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.order - b.order || a.menuLabel.localeCompare(b.menuLabel))
    .map((p) => ({ label: p.menuLabel, group: p.group || "More", href: `/associations/${encodeURIComponent(associationId)}/p/${p.slug}` }));
}
