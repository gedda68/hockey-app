// lib/auth/adminRouteAccess.ts
// Pure admin UI route access rules — shared by middleware.ts and Vitest (K3).
// Edge-safe: no Node-only imports.

import { HOME_GALLERY_ROLES, MEDIA_CONTENT_ADMIN_ROLES } from "@/lib/auth/mediaContentRoles";

export interface AdminRouteScopedRole {
  role: string;
  scopeType: "global" | "association" | "club" | "team";
  scopeId?: string;
}

/** Subset of session fields needed for /admin and /portal path checks */
export interface AdminRouteSession {
  role: string;
  scopedRoles?: AdminRouteScopedRole[];
  associationId?: string | null;
  clubId?: string | null;
  clubSlug?: string | null;
}

// ── Role sets (keep in sync with middleware.ts + docs/domain/ROLE_MATRIX.md) ──

const SUPER_ADMIN = ["super-admin"];

const ASSOCIATION_ROLES = ["super-admin", "association-admin"];

/** Association subtree in admin UI — competition coordinators without finance (B5). */
const ASSOCIATION_TREE_ROLES = [
  "super-admin",
  "association-admin",
  "assoc-competition",
];

const ASSOC_STAFF_ROLES = [
  "super-admin",
  "association-admin",
  "assoc-committee",
  "assoc-coach",
  "assoc-selector",
  "assoc-registrar",
  "assoc-competition",
  "media-marketing",
];

const CLUB_AND_ABOVE = ["super-admin", "association-admin", "club-admin"];

/** Roles that may use /admin/bulk-import (API still enforces per-entity permissions). */
const BULK_IMPORT_PAGE_ROLES = [
  ...CLUB_AND_ABOVE,
  "assoc-committee",
  "assoc-coach",
  "assoc-selector",
  "assoc-registrar",
  "assoc-competition",
  "media-marketing",
  "registrar",
  "team-selector",
];

/**
 * Association staff who can look (not change) at clubs, members and players for oversight. The APIs scope them
 * to their own association and give them view-only permissions; media/marketing is left out.
 */
const ASSOC_OVERSIGHT = [
  "assoc-committee",
  "assoc-coach",
  "assoc-selector",
  "assoc-registrar",
  "assoc-competition",
];

const CLUB_MANAGEMENT = [
  "super-admin",
  "association-admin",
  "club-admin",
  "club-committee",
  "registrar",
];

const TEAM_STAFF = [
  "super-admin",
  "association-admin",
  "club-admin",
  "coach",
  "manager",
];

const PLAYER_MANAGEMENT = [
  "super-admin",
  "association-admin",
  "club-admin",
  "club-committee",
  "registrar",
  "coach",
  "manager",
];

const NOMINATION_ACCESS = [
  "super-admin",
  "association-admin",
  "assoc-selector",
  "assoc-coach",
  "club-admin",
  "team-selector",
  "coach",
];

const FINANCE_ROLES = [
  "super-admin",
  "association-admin",
  "assoc-committee",
  "assoc-registrar",
  "club-admin",
  "club-committee",
  "registrar",
];

const SETTINGS_ROLES = [
  "super-admin",
  "association-admin",
  "assoc-committee",
  "media-marketing",
  "club-admin",
  "club-committee",
];

/** Team selection policy UI + hubs (keep in sync with menuConfig SELECTION_POLICY_ROLES). */
const SELECTION_POLICY_ROLES = [
  "super-admin",
  "association-admin",
  "assoc-committee",
  "assoc-coach",
  "assoc-selector",
  "assoc-registrar",
  "assoc-competition",
  "media-marketing",
  "club-admin",
  "club-committee",
  "registrar",
  "coach",
  "manager",
  "team-selector",
];

const ANY_ADMIN = [
  "super-admin",
  "association-admin",
  "assoc-committee",
  "assoc-coach",
  "assoc-selector",
  "assoc-registrar",
  "assoc-competition",
  "media-marketing",
  "club-admin",
  "club-committee",
  "registrar",
  "coach",
  "manager",
  "umpire",
  "technical-official",
  "volunteer",
  "team-selector",
];

const PORTAL_ROLES = ["player", "member", "parent", ...ANY_ADMIN];

/**
 * Self-service pages: every signed-in person, whatever their role (including imported/unrecognised
 * roles), can view and edit their OWN details, registration and fees. The APIs behind them are scoped to
 * the signed-in member's own record.
 */
export const SELF_SERVICE = ["*"];
/** Where people without an admin area land: their own registration page. */
export const SELF_SERVICE_LANDING = "/admin/my-registration";
export const isAdminRole = (role: string) => ANY_ADMIN.includes(role);

interface RouteRule {
  pattern: RegExp;
  allowedRoles: string[];
  scopeCheck?: boolean;
}

const ROUTE_RULES: RouteRule[] = [
  { pattern: /^\/admin\/users(\/|$)/, allowedRoles: SUPER_ADMIN },
  // Logins & access: every administrator manages the logins below them (the API enforces the hierarchy).
  { pattern: /^\/admin\/accounts(\/|$)/, allowedRoles: ["super-admin", "association-admin", "club-admin"] },
  { pattern: /^\/admin\/global-config(\/|$)/, allowedRoles: SUPER_ADMIN },
  { pattern: /^\/admin\/config(\/|$)/, allowedRoles: SUPER_ADMIN },

  // Members, players and parents get a personal dashboard (their own playing stats and shortcuts).
  { pattern: /^\/admin\/dashboard(\/|$)/, allowedRoles: [...ANY_ADMIN, "member", "player", "parent"] },
  { pattern: /^\/admin\/profile(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/my-profile(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/my-privacy(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/my-draft(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/training-outbox(\/|$)/, allowedRoles: SUPER_ADMIN },
  { pattern: /^\/admin\/onboarding(\/|$)/, allowedRoles: ["super-admin", "association-admin"] },
  { pattern: /^\/admin\/draft(\/|$)/, allowedRoles: ["super-admin", "association-admin", "assoc-committee", "assoc-registrar", "assoc-competition", "club-admin", "registrar"] },
  { pattern: /^\/admin\/member-protection(\/|$)/, allowedRoles: ["super-admin", "association-admin"] },
  { pattern: /^\/admin\/privacy-incidents(\/|$)/, allowedRoles: ["super-admin", "association-admin", "club-admin", "registrar", "assoc-registrar"] },
  { pattern: /^\/admin\/system-health(\/|$)/, allowedRoles: ["super-admin"] },
  { pattern: /^\/admin\/privacy-requests(\/|$)/, allowedRoles: ["super-admin", "association-admin", "club-admin", "registrar"] },
  { pattern: /^\/admin\/nominate(\/|$)/, allowedRoles: SELF_SERVICE },
  // Who may appoint which role is decided by the matrix in the API; the page just needs to open.
  { pattern: /^\/admin\/role-appointments(\/|$)/, allowedRoles: ANY_ADMIN },
  { pattern: /^\/admin\/(meetings|disciplinary-register)(\/|$)/, allowedRoles: ANY_ADMIN },
  { pattern: /^\/admin\/role-holders(\/|$)/, allowedRoles: ANY_ADMIN },
  { pattern: /^\/admin\/team-entries(\/|$)/, allowedRoles: ["super-admin", "club-admin", "club-committee"] },
  { pattern: /^\/admin\/club-fixtures(\/|$)/, allowedRoles: ["super-admin", "club-admin", "club-committee", "coach", "manager", "team-selector"] },
  { pattern: /^\/admin\/social(\/|$)/, allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee", "media-marketing"] },
  { pattern: /^\/admin\/announcements(\/|$)/, allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee", "media-marketing"] },
  { pattern: /^\/admin\/deliveries(\/|$)/, allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee", "registrar"] },
  { pattern: /^\/admin\/club-health(\/|$)/, allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee", "registrar"] },
  { pattern: /^\/admin\/reports(\/|$)/, allowedRoles: ANY_ADMIN },

  { pattern: /^\/admin\/settings\/home-gallery(\/|$)/, allowedRoles: HOME_GALLERY_ROLES, scopeCheck: true },
  { pattern: /^\/admin\/settings(\/|$)/, allowedRoles: SETTINGS_ROLES, scopeCheck: true },

  {
    pattern: /^\/admin\/associations\/selection-policy(\/|$)/,
    allowedRoles: SELECTION_POLICY_ROLES,
  },
  {
    pattern: /^\/admin\/associations\/[^/]+\/selection-policy(\/|$)/,
    allowedRoles: SELECTION_POLICY_ROLES,
    scopeCheck: true,
  },
  // The all-clubs selection policy page is for the association; a club's people use their own club's page below.
  {
    pattern: /^\/admin\/clubs\/selection-policy(\/|$)/,
    allowedRoles: ["super-admin", "association-admin", ...ASSOC_OVERSIGHT],
  },
  {
    pattern: /^\/admin\/clubs\/[^/]+\/selection-policy(\/|$)/,
    allowedRoles: SELECTION_POLICY_ROLES,
    scopeCheck: true,
  },

  /** Association directory + per-org pages (profile edit, venues, etc.) — all association staff. */
  { pattern: /^\/admin\/associations(\/|$)/, allowedRoles: ASSOC_STAFF_ROLES, scopeCheck: true },
  { pattern: /^\/admin\/tournaments(\/|$)/, allowedRoles: ASSOCIATION_ROLES, scopeCheck: true },

  { pattern: /^\/admin\/representative(\/|$)/, allowedRoles: ASSOC_STAFF_ROLES, scopeCheck: true },

  // News and events share one list with their APIs (lib/auth/mediaContentRoles.ts), so page, menu and API agree.
  { pattern: /^\/admin\/news(\/|$)/, allowedRoles: MEDIA_CONTENT_ADMIN_ROLES },
  { pattern: /^\/admin\/events(\/|$)/, allowedRoles: MEDIA_CONTENT_ADMIN_ROLES },

  /** A club's side of the player draft: club management. */
  {
    pattern: /^\/admin\/clubs\/[^/]+\/draft(\/|$)/,
    allowedRoles: ["club-admin", "registrar", "super-admin"],
    scopeCheck: true,
  },

  /** Match rosters: whoever picks teams for a club's matches, not only club management. */
  {
    pattern: /^\/admin\/clubs\/[^/]+\/match-rosters(\/|$)/,
    allowedRoles: [...CLUB_MANAGEMENT, "coach", "manager", "team-selector"],
    scopeCheck: true,
  },

  /** The club directory itself is for the association and above; a club's people never see other clubs. */
  { pattern: /^\/admin\/clubs\/?$/, allowedRoles: ["super-admin", "association-admin", ...ASSOC_OVERSIGHT], scopeCheck: true },

  /** Read-only oversight: association staff may open the lists and detail pages (a club's page is its form, shown locked), never create pages. */
  {
    pattern: /^\/admin\/clubs\/?$|^\/admin\/clubs\/(?!new\/?$|selection-policy\/?$)[^/]+(\/edit)?\/?$/,
    allowedRoles: [...CLUB_MANAGEMENT, ...ASSOC_OVERSIGHT],
    scopeCheck: true,
  },
  {
    pattern: /^\/admin\/members\/?$|^\/admin\/members\/(?!create\/?$)[^/]+\/?$/,
    allowedRoles: [...CLUB_MANAGEMENT, ...ASSOC_OVERSIGHT],
    scopeCheck: true,
  },
  {
    pattern: /^\/admin\/players\/?$|^\/admin\/players\/(?!new\/?$)[^/]+\/?$/,
    allowedRoles: [...PLAYER_MANAGEMENT, ...ASSOC_OVERSIGHT],
    scopeCheck: true,
  },

  /** A club's own branding page: the same people who may change its website. The save is checked again by the API (club.edit). */
  { pattern: /^\/admin\/clubs\/[^/]+\/branding\/?$/, allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee"], scopeCheck: true },
  /** Club directory + club profile edit — club management roles, not only club-admin. */
  { pattern: /^\/admin\/clubs(\/|$)/, allowedRoles: CLUB_MANAGEMENT, scopeCheck: true },
  { pattern: /^\/admin\/fees(\/|$)/, allowedRoles: FINANCE_ROLES, scopeCheck: true },
  { pattern: /^\/admin\/books(\/|$)/, allowedRoles: FINANCE_ROLES },
  { pattern: /^\/admin\/insights(\/|$)/, allowedRoles: ANY_ADMIN },
  { pattern: /^\/admin\/shop(\/|$)/, allowedRoles: FINANCE_ROLES },

  { pattern: /^\/admin\/members(\/|$)/, allowedRoles: CLUB_MANAGEMENT, scopeCheck: true },
  { pattern: /^\/admin\/club-registrations(\/|$)/, allowedRoles: CLUB_MANAGEMENT, scopeCheck: true },
  { pattern: /^\/admin\/association-registrations(\/|$)/, allowedRoles: ["super-admin", "association-admin", "assoc-committee", "assoc-registrar"], scopeCheck: true },

  { pattern: /^\/admin\/players(\/|$)/, allowedRoles: PLAYER_MANAGEMENT, scopeCheck: true },
  // Dashboard card lists: active umpires, technical officials and coaches
  { pattern: /^\/admin\/(umpires|technical-officials|coaches)\/?$/, allowedRoles: [...PLAYER_MANAGEMENT, ...ASSOC_OVERSIGHT], scopeCheck: true },
  { pattern: /^\/admin\/teams(\/|$)/, allowedRoles: TEAM_STAFF, scopeCheck: true },

  { pattern: /^\/admin\/nominations(\/|$)/, allowedRoles: NOMINATION_ACCESS, scopeCheck: true },
  { pattern: /^\/admin\/nomination-windows(\/|$)/, allowedRoles: NOMINATION_ACCESS, scopeCheck: true },
  {
    pattern: /^\/admin\/ballots(\/|$)/,
    allowedRoles: [
      "super-admin",
      "association-admin",
      "assoc-committee",
      "assoc-registrar",
      "assoc-selector",
      "club-admin",
      "club-committee",
      "registrar",
    ],
  },

  { pattern: /^\/admin\/my-registrations(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/my-registration(\/|$)/, allowedRoles: SELF_SERVICE },
  // Limited member view for club/association admins — the API enforces scope per member.
  { pattern: /^\/admin\/registrations(\/|$)/, allowedRoles: ["super-admin", "association-admin", "assoc-committee", "assoc-registrar", "club-admin", "club-committee", "registrar"] },
  { pattern: /^\/admin\/my-fees(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/squads(\/|$)/, allowedRoles: ["super-admin", "association-admin", "assoc-selector", "assoc-committee", "club-admin", "club-committee", "coach", "manager", "team-selector"] },
  { pattern: /^\/admin\/result-disputes(\/|$)/, allowedRoles: ["super-admin", "association-admin", "assoc-competition", "club-admin", "club-committee", "coach", "team-manager"] },
  { pattern: /^\/admin\/(my-appointments|my-meetings|my-duties|my-pay|my-availability|my-children|family-account|admin-handover|guardian-approvals|notifications|following|chat)(\/|$)/, allowedRoles: SELF_SERVICE },
  // Levels (none/own/read/edit/admin) are checked inside the /api/records routes, so the pages open to everyone signed in.
  { pattern: /^\/admin\/(training|injuries|incidents)(\/|$)/, allowedRoles: SELF_SERVICE },

  // Anyone signed in may ask for an exemption; the API limits what each person can see and decide.
  // Panel members may hold any role; the API only lets panel members and organisation administrators in.
  { pattern: /^\/admin\/selection-panel(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/selection-events(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/selection-appeals(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/transfers(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/credential-settings(\/|$)/, allowedRoles: ["super-admin", "association-admin", "assoc-competition"] },
  { pattern: /^\/admin\/suspensions(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/integrity-cases(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/credentials(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/exemptions(\/|$)/, allowedRoles: SELF_SERVICE },
  { pattern: /^\/admin\/(audit|export-log)(\/|$)/, allowedRoles: ["super-admin", "association-admin", "club-admin"] },
  {
    pattern: /^\/admin\/role-requests(\/|$)/,
    allowedRoles: [
      "super-admin",
      "association-admin",
      "assoc-registrar",
      "club-admin",
      "registrar",
    ],
  },
  {
    pattern: /^\/admin\/role-expiry(\/|$)/,
    allowedRoles: ["super-admin", "association-admin", "club-admin", "registrar"],
  },

  {
    pattern: /^\/admin\/team-tournaments(\/|$)/,
    allowedRoles: [
      "super-admin",
      "association-admin",
      "assoc-registrar",
      "club-admin",
      "registrar",
    ],
    scopeCheck: true,
  },

  // Drop-down lists change what every form offers across the club, so the committee doesn't edit them.
  { pattern: /^\/admin\/(configuration\/lists|categories)(\/|$)/, allowedRoles: ["super-admin", "association-admin", "assoc-committee", "club-admin", "registrar"] },
  { pattern: /^\/admin\/bulk-import(\/|$)/, allowedRoles: BULK_IMPORT_PAGE_ROLES },

  { pattern: /^\/admin(\/|$)/, allowedRoles: ANY_ADMIN },

  /** Mutating/read admin JSON APIs — must be at least an admin-area role (B4). */
  { pattern: /^\/api\/admin\//, allowedRoles: ANY_ADMIN },

  { pattern: /^\/portal(\/|$)/, allowedRoles: PORTAL_ROLES },
];

/**
 * Fixed pages that live directly under /admin/clubs/ and /admin/associations/. Their first path segment is a
 * page name, not an organisation id, so the scope check must not treat it as one.
 */
const RESERVED_CLUB_SEGMENTS = ["new", "selection-policy"];
const RESERVED_ASSOC_SEGMENTS = ["new", "selection-policy", "fees", "positions", "hierarchy"];

/** Organisation id in the path, or null for fixed pages such as /admin/associations/fees. */
export function pathOrgIds(pathname: string): { clubId: string | null; assocId: string | null } {
  const club = pathname.match(/\/clubs\/([^/?\s]+)/)?.[1] ?? null;
  const assoc = pathname.match(/\/associations\/([^/?\s]+)/)?.[1] ?? null;
  return {
    clubId: club && !RESERVED_CLUB_SEGMENTS.includes(club) ? club : null,
    assocId: assoc && !RESERVED_ASSOC_SEGMENTS.includes(assoc) ? assoc : null,
  };
}

const CLUB_SCOPED_ROLES = [
  "club-admin",
  "club-committee",
  "registrar",
  "coach",
  "manager",
  "team-selector",
  "volunteer",
  "umpire",
  "technical-official",
];

export const ASSOC_SCOPED_ROLES = [
  "association-admin",
  "assoc-committee",
  "assoc-coach",
  "assoc-selector",
  "assoc-registrar",
  "assoc-competition",
  "media-marketing",
];

function hasAccessViaScopedRoles(
  allowedRoles: string[],
  currentPath: string,
  scopedRoles: AdminRouteScopedRole[],
): boolean {
  if (scopedRoles.length === 0) return false;
  const { clubId: pathClub, assocId: pathAssoc } = pathOrgIds(currentPath);

  return scopedRoles.some((sr) => {
    if (!allowedRoles.includes(sr.role)) return false;
    if (sr.scopeType === "global") return true;

    if (pathAssoc) {
      if (sr.scopeType === "association") return sr.scopeId === pathAssoc;
      return false;
    }
    if (pathClub) {
      if (sr.scopeType === "club") return sr.scopeId === pathClub;
      if (sr.scopeType === "association") return true;
      return false;
    }
    return true;
  });
}

/**
 * The session's role list, reduced to the role and organisation in use right now. A person who switches
 * organisation keeps the list they signed in with; roles held elsewhere must not open pages while acting here.
 */
export function activeScopedRoles(session: AdminRouteSession): AdminRouteScopedRole[] {
  return (session.scopedRoles ?? []).filter((sr) => {
    if (sr.role !== session.role) return false;
    if (sr.scopeType === "global") return true;
    if (sr.scopeType === "club") return !!session.clubId && sr.scopeId === session.clubId;
    if (sr.scopeType === "association") return !!session.associationId && !session.clubId && sr.scopeId === session.associationId;
    return sr.scopeType === "team" ? !!session.clubId : false;
  });
}

/**
 * Returns whether an authenticated user may access this pathname under admin/portal rules.
 * Does not handle public paths, password-change redirects, or unauthenticated users.
 */
export function evaluateAdminRouteAccess(
  pathname: string,
  session: AdminRouteSession,
): "allow" | "deny" {
  const role = session.role || "public";
  const scopedRoles = session.scopedRoles ?? [];

  for (const rule of ROUTE_RULES) {
    if (!rule.pattern.test(pathname)) continue;

    const primaryAllowed = rule.allowedRoles.includes("*") || rule.allowedRoles.includes(role);
    const scopedAllowed = hasAccessViaScopedRoles(
      rule.allowedRoles,
      pathname,
      scopedRoles,
    );

    if (!primaryAllowed && !scopedAllowed) {
      return "deny";
    }

    if (rule.scopeCheck) {
      const { clubId: pathClub, assocId: pathAssoc } = pathOrgIds(pathname);

      if (pathClub) {
        const pathClubId = pathClub;
        if (CLUB_SCOPED_ROLES.includes(role)) {
          const matchesById = session.clubId === pathClubId;
          const matchesBySlug = session.clubSlug === pathClubId;
          if (
            session.clubId &&
            !matchesById &&
            !matchesBySlug &&
            !scopedAllowed
          ) {
            return "deny";
          }
        }
      }

      if (pathAssoc) {
        const pathAssocId = pathAssoc;
        if (ASSOC_SCOPED_ROLES.includes(role)) {
          if (
            session.associationId &&
            session.associationId !== pathAssocId &&
            !scopedAllowed
          ) {
            return "deny";
          }
        }
        if (CLUB_SCOPED_ROLES.includes(role) && !scopedAllowed) {
          return "deny";
        }
      }
    }

    return "allow";
  }

  return "allow";
}

/**
 * Menu check: may a person holding any of these roles open this page? Role rules only (organisation ids
 * in the path are the API's and the page's concern), so the sidebar never offers a link that would be refused.
 */
export function canOpenAdminPath(pathname: string, roles: string[]): boolean {
  const list = roles.filter(Boolean);
  if (list.length === 0) return false;
  return evaluateAdminRouteAccess(pathname, {
    role: list[0],
    scopedRoles: list.map((role) => ({ role, scopeType: "global" as const })),
  }) === "allow";
}
