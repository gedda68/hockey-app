// lib/admin/buildMenu.ts
// The admin menu a person sees, built from their role(s), organisation and matrix areas. The sidebar and the
// dashboard's quick-access tiles both use this, so the tiles are exactly the pages the menu offers.

import { menuConfig, type MenuItem } from "@/app/(admin)/admin/global-config/menuConfig";
import type { User } from "@/lib/auth/AuthContext";
import { canOpenAdminPath } from "@/lib/auth/adminRouteAccess";
import { limitMenuForRole, withoutDuplicates } from "@/lib/admin/roleMenuLimits";
import { ASSOC_SECTION_ICONS, ASSOC_SECTION_LABELS, regroupForAssociation } from "@/lib/admin/associationMenu";

// Roles that are scoped to a club
const SIDEBAR_CLUB_ROLES = [
  "club-admin", "club-committee", "registrar", "coach", "manager",
  "team-selector", "volunteer", "umpire", "technical-official",
];

// Roles that are scoped to an association
const SIDEBAR_ASSOC_ROLES = [
  "association-admin", "assoc-committee", "assoc-coach",
  "assoc-selector", "assoc-registrar", "assoc-competition", "media-marketing",
];

// ── Menu building ─────────────────────────────────────────────────────────────

/**
 * Returns all roles the user effectively holds (primary + any scoped roles).
 * Used to match against allowedRoles on menu items.
 */
function getUserRoles(user: User): string[] {
  const roles = new Set<string>([user.role]);
  for (const sr of user.scopedRoles ?? []) {
    if (!sr?.role) continue;
    // Roles held in another organisation don't open menu items here. Roles in the organisation being worked
    // in (and global / team ones) combine with the active role.
    if (sr.scopeType === "club" && user.clubId && sr.scopeId && sr.scopeId !== user.clubId) continue;
    if (sr.scopeType === "association" && user.associationId && sr.scopeId && sr.scopeId !== user.associationId) continue;
    if (sr.scopeType === "club" && !user.clubId) continue;
    if (sr.scopeType === "association" && !user.associationId) continue;
    roles.add(sr.role);
  }
  return Array.from(roles);
}

const MENU_SECTION_ORDER = [
  "workspace",
  "overview",
  "a_competition",
  "a_tournament",
  "a_nominations",
  "a_selected",
  "a_umpires",
  "a_clubs",
  "a_assocs",
  "a_people",
  "a_insights",
  "competition",
  "directory",
  "governance",
  "finance",
  "welfare",
  "content",
  "reporting",
  "personal",
  "participation",
  "platform",
  "other",
] as const;

const MENU_SECTION_LABELS: Record<string, string> = {
  ...ASSOC_SECTION_LABELS,
  workspace: "Your organisation",
  overview: "Overview",
  competition: "Competition",
  directory: "People & clubs",
  finance: "Finance",
  governance: "Access & roles",
  welfare: "Safety & wellness",
  content: "Content",
  reporting: "Reporting & data",
  personal: "My account",
  participation: "Get involved",
  platform: "Configuration",
  other: "More",
};

/** Header icons for the sidebar's collapsible groups. */
export const MENU_SECTION_ICONS: Record<string, string> = {
  ...ASSOC_SECTION_ICONS,
  competition: "🏑", directory: "👥", finance: "💰", governance: "🛡️", welfare: "🩺", content: "📣",
  reporting: "📊", personal: "🙋", participation: "🤝", platform: "⚙️", other: "📁",
};

/** Groups shown as plain top-level links (your organisation and the dashboard) rather than collapsible headers. */
export const PINNED_SECTIONS = new Set(["workspace", "overview"]);

/** The most specific menu link that matches a path: the longest href that is a prefix of it. */
function bestMatchLength(item: MenuItem, pathname: string): number {
  let best = 0;
  const hrefPath = item.href?.split("?")[0] ?? "";
  if (hrefPath && hrefPath !== "#" && (pathname === hrefPath || pathname.startsWith(hrefPath + "/"))) best = hrefPath.length;
  for (const sub of item.subItems ?? []) best = Math.max(best, bestMatchLength(sub, pathname));
  return best;
}

/** Which collapsible group holds the page being viewed, so the sidebar opens it. */
export function activeGroupKey(groups: { key: string; items: MenuItem[] }[], pathname: string): string | null {
  let key: string | null = null;
  let len = 0;
  for (const g of groups) {
    if (PINNED_SECTIONS.has(g.key)) continue;
    for (const item of g.items) {
      const l = bestMatchLength(item, pathname);
      if (l > len) { len = l; key = g.key; }
    }
  }
  return key;
}

export function groupMenuBySection(items: MenuItem[]): { key: string; label: string; items: MenuItem[] }[] {
  const buckets = new Map<string, MenuItem[]>();
  for (const item of items) {
    const sec = item.section ?? "other";
    const list = buckets.get(sec) ?? [];
    list.push(item);
    buckets.set(sec, list);
  }
  const ordered: string[] = [];
  for (const k of MENU_SECTION_ORDER) {
    if (buckets.has(k)) ordered.push(k);
  }
  for (const k of buckets.keys()) {
    if (!ordered.includes(k)) ordered.push(k);
  }
  return ordered.map((key) => ({
    key,
    label: MENU_SECTION_LABELS[key] ?? key,
    items: buckets.get(key)!,
  }));
}

/**
 * Returns true if the user should see a given menu item.
 * Rules:
 *   1. super-admin always sees everything.
 *   2. If item.allowedRoles is absent/empty → visible to all admin-area users.
 *   3. Otherwise → user's role(s) must intersect allowedRoles.
 */
/** Entries whose link is rewritten for the person's own organisation below, so the generic href is not the page they open. */
const REWRITTEN_LABELS = new Set(["Fees", "Financials", "Team selection policy", "Match rosters", "Competition panel", "League setup", "Events", "All Events", "New Event"]);

/** The menu never offers a page the route rules would refuse (a dead link). */
function pageOpens(item: MenuItem, userRoles: string[]): boolean {
  if (item.subItems?.length || REWRITTEN_LABELS.has(item.label)) return true;
  if (!item.href || item.href === "#" || /^https?:/.test(item.href)) return true;
  return canOpenAdminPath(item.href.split("?")[0], userRoles);
}

function canSeeItem(item: MenuItem, userRoles: string[], areas?: Record<string, string> | null): boolean {
  if (userRoles.includes("super-admin")) return true;
  if (!pageOpens(item, userRoles)) return false;
  if (!item.allowedRoles || item.allowedRoles.length === 0) return true;
  if (!item.allowedRoles.some((r) => userRoles.includes(r))) return false;
  // Matrix role holders also need a non "—" code in at least one of the item's areas.
  if (areas && item.areas && item.areas.length > 0) return item.areas.some((a) => (areas[a] ?? "-") !== "-");
  return true;
}

/**
 * Recursively filter the menu tree based on the user's roles.
 * Items with sub-items are only included if at least one sub-item survives.
 */
function filterMenu(items: MenuItem[], userRoles: string[], areas?: Record<string, string> | null): MenuItem[] {
  return items
    .filter((item) => canSeeItem(item, userRoles, areas))
    .map((item) => {
      if (!item.subItems) return item;
      const visibleSubs = filterMenu(item.subItems, userRoles, areas);
      return { ...item, subItems: visibleSubs };
    })
    .filter((item) => !item.subItems || item.subItems.length > 0);
}

/**
 * Returns the "Fees" item with the correct href for the user's scope:
 *   club role  → /admin/clubs/{clubRef}/fees
 *   assoc role → /admin/associations/{assocId}/fees
 *   fallback   → /admin/fees
 */
function resolvedFeesItem(
  role: string,
  clubRef: string | null | undefined,
  assocId: string | null | undefined
): MenuItem {
  if (SIDEBAR_CLUB_ROLES.includes(role) && clubRef) {
    return { label: "Fees", href: `/admin/clubs/${clubRef}/fees`, icon: "💵", description: "Club fee management" };
  }
  if (SIDEBAR_ASSOC_ROLES.includes(role) && assocId) {
    return { label: "Fees", href: `/admin/associations/${assocId}/fees`, icon: "💵", description: "Association fee management" };
  }
  return { label: "Rep fees", href: "/admin/fees", icon: "💵", description: "Representative nomination fees" };
}

/** Primary “Team selection policy” menu target: scoped org, else association hub. */
function resolvedSelectionPolicyHref(user: User): string {
  const roles = getUserRoles(user);
  if (roles.includes("super-admin")) {
    return "/admin/associations/selection-policy";
  }
  if (roles.some((r) => SIDEBAR_CLUB_ROLES.includes(r))) {
    const ref = user.clubSlug || user.clubId;
    if (ref) return `/admin/clubs/${ref}/selection-policy`;
  }
  if (roles.some((r) => SIDEBAR_ASSOC_ROLES.includes(r)) && user.associationId) {
    return `/admin/associations/${user.associationId}/selection-policy`;
  }
  return "/admin/associations/selection-policy";
}

/** League wizard — association-scoped roles go straight to their org; super-admin to directory. */
const LEAGUE_SETUP_ROLES = [
  "association-admin",
  "assoc-committee",
  "assoc-registrar",
  "assoc-competition",
  "media-marketing",
];

function resolvedLeagueSetupHref(user: User): string {
  const roles = getUserRoles(user);
  if (roles.includes("super-admin")) {
    return "/admin/associations";
  }
  if (roles.some((r) => LEAGUE_SETUP_ROLES.includes(r)) && user.associationId) {
    return `/admin/associations/${user.associationId}/competitions`;
  }
  return "/admin/associations";
}

/** Financials — association-scoped roles go to their org; super-admin to directory. */
const FINANCIALS_ROLES = [
  "association-admin",
  "assoc-committee",
  "assoc-registrar",
];

function resolvedFinancialsHref(user: User): string {
  const roles = getUserRoles(user);
  if (roles.includes("super-admin")) return "/admin/associations";
  if (roles.some((r) => FINANCIALS_ROLES.includes(r)) && user.associationId) {
    return `/admin/associations/${user.associationId}/financials`;
  }
  return "/admin/associations";
}

/**
 * Builds the full visible menu for a user:
 *   1. Start from menuConfig (role-filtered).
 *   2. Replace the generic "Fees" item with a scope-specific one.
 *   3. Prepend a contextual "My Club" / "My Association" item.
 */
import { hiddenOfficiatingHrefs } from "@/lib/member/officialStatus";
import { hiddenFactHrefs } from "@/lib/member/menuFactsRules";

export function buildMenuForUser(user: User | null): MenuItem[] {
  if (!user) return [];

  const role = user.role;
  const clubRef = user.clubSlug || user.clubId;
  const assocId = user.associationId;
  const userRoles = getUserRoles(user);

  // ── 1. Filter all items by allowedRoles ─────────────────────────────────────
  // Only people who hold matrix roles in this organisation are filtered by area; everyone else is unchanged.
  const matrixAreas = user.access && user.access.roles.length > 0 ? user.access.areas : null;
  let items = filterMenu(menuConfig, userRoles, matrixAreas);
  // The family pages are for recorded parents/guardians only (unknown = leave them visible).
  if (user.family && !user.family.hasChildren) {
    items = items.filter((i) => i.href !== "/admin/my-children" && i.href !== "/admin/family-account" && i.href !== "/admin/guardian-approvals");
  }

  // Officials' pages are for people on an official register (or paid for a service); unknown = leave them visible.
  const hidden = hiddenOfficiatingHrefs(user.officiating);
  if (hidden.length) items = items.filter((i) => !hidden.includes(i.href));
  // A plain member only sees appointments, meetings, injuries and incidents when there is something in them.
  const noFacts = hiddenFactHrefs(user.menuFacts, role);
  if (noFacts.length) items = items.filter((i) => !noFacts.includes(i.href));

  // ── 2. Replace generic Fees / selection policy hrefs with scope-specific ones
  const fees = resolvedFeesItem(role, clubRef, assocId);
  const selectionPolicyHref = resolvedSelectionPolicyHref(user);
  const leagueSetupHref = resolvedLeagueSetupHref(user);
  const financialsHref = resolvedFinancialsHref(user);

  // Events: scope-aware hrefs
  const eventsHref = SIDEBAR_CLUB_ROLES.includes(role) && clubRef
    ? `/admin/clubs/${clubRef}/events`
    : SIDEBAR_ASSOC_ROLES.includes(role) && assocId
    ? `/admin/associations/${assocId}/events`
    : "/admin/events";

  const eventsCreateHref = SIDEBAR_CLUB_ROLES.includes(role) && clubRef
    ? `/admin/events/create?scope=club&scopeId=${clubRef}&returnTo=/admin/clubs/${clubRef}/events`
    : SIDEBAR_ASSOC_ROLES.includes(role) && assocId
    ? `/admin/events/create?scope=association&scopeId=${assocId}&returnTo=/admin/associations/${assocId}/events`
    : "/admin/events/create";

  // "Club website" points at the signed-in person's own club; without one there is nothing to open.
  items = items.filter((i) => i.label !== "Club website" || Boolean(clubRef));

  items = items.map((item) => {
    if (item.label === "Club website") return { ...item, href: `/admin/clubs/${clubRef}/website` };
    if (item.label === "Fees") return { ...item, href: fees.href };
    if (item.label === "Financials") return { ...item, href: financialsHref };
    if (item.label === "Team selection policy") {
      return { ...item, href: selectionPolicyHref };
    }
    if (item.label === "Match rosters") {
      return { ...item, href: clubRef ? `/admin/clubs/${clubRef}/match-rosters` : item.href };
    }
    if (item.label === "Competition panel") {
      return {
        ...item,
        href: assocId
          ? `/admin/associations/${assocId}/competition-panel`
          : item.href,
      };
    }
    if (item.label === "League setup") {
      return { ...item, href: leagueSetupHref };
    }
    if (item.label === "Events") {
      return {
        ...item,
        href: eventsHref,
        subItems: item.subItems?.map((sub) => {
          if (sub.label === "All Events") return { ...sub, href: eventsHref };
          if (sub.label === "New Event")  return { ...sub, href: eventsCreateHref };
          return sub;
        }),
      };
    }
    // Also fix "Rep Fees" sub-item inside "Representative" for assoc roles
    if (item.label === "Representative" && item.subItems) {
      return {
        ...item,
        subItems: item.subItems.map((sub) =>
          sub.label === "Rep Fees" ? sub : sub
        ),
      };
    }
    return item;
  });

  // ── 3. Prepend context item (My Club / My Association) ──────────────────────
  if (SIDEBAR_CLUB_ROLES.includes(role) && clubRef) {
    const myClub: MenuItem = {
      label: "My Club",
      href: `/admin/clubs/${clubRef}/edit`,
      icon: "🏢",
      description: "Club management",
      section: "workspace",
    };
    items = [myClub, ...items];
  } else if (SIDEBAR_ASSOC_ROLES.includes(role) && assocId) {
    const myAssoc: MenuItem = {
      label: "My Association",
      href: `/admin/associations/${assocId}`,
      icon: "🏛️",
      description: "Association management",
      section: "workspace",
    };
    items = [myAssoc, ...items];
    // An association gets its own groups (competitions, tournaments, nominations, selected teams, umpire pool...).
    items = regroupForAssociation({ items, associationId: assocId, orgBelow: user.orgBelow, opens: (p) => canOpenAdminPath(p, userRoles) });
  }

  // Trim what this role has no reason to be shown, and drop a page listed twice. The super admin sees everything.
  if (role !== "super-admin") items = withoutDuplicates(limitMenuForRole(items, role));
  return items;
}


/**
 * Is this menu link the page being viewed? The path must match, and when the link carries a query
 * (e.g. /admin/categories?list=gender) the page's query must match too, so each list highlights on its own.
 */
export function hrefActive(href: string, pathname: string, search: string = ""): boolean {
  if (!href || href === "#") return false;
  const [path, query = ""] = href.split("?");
  if (!(pathname === path || pathname.startsWith(path + "/"))) return false;
  if (!query) return true;
  const want = new URLSearchParams(query);
  const have = new URLSearchParams(search);
  for (const [k, v] of want) if (have.get(k) !== v) return false;
  return true;
}

/** True when the link or anything beneath it is the page being viewed. */
export function itemActive(item: { href: string; subItems?: { href: string; subItems?: unknown[] }[] }, pathname: string, search: string = ""): boolean {
  if (hrefActive(item.href, pathname, search)) return true;
  return (item.subItems ?? []).some((s) => itemActive(s as never, pathname, search));
}
