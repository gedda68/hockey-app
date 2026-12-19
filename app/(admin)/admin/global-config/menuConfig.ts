// app/admin/global-config/menuConfig.ts
// Shared menu configuration for sidebar and dashboard.
//
// allowedRoles controls visibility:
//   undefined / absent  → visible to ALL admin-area roles
//   string[]            → visible only to those specific roles
//   (super-admin always sees everything regardless)
//
// Rule: only add hrefs for pages that actually exist under app/admin/.
// Planned-but-not-built items are commented out until pages are created.

export interface MenuItem {
  label: string;
  href: string;
  icon: string;
  description?: string;
  badge?: string;
  /** A live count shown beside the label: "following" = unread live updates for things the member follows. */
  liveBadge?: "following" | "chat";
  color?: string;
  /**
   * Sidebar grouping key (top-level items only). Render order follows MENU_SECTION_ORDER
   * in AdminSidebar.
   */
  section?: string;
  /** If present, only users whose primary OR scoped role is in this list can see the item. */
  allowedRoles?: string[];
  /**
   * Roles & Access Matrix areas (any of). Applies only to people who hold matrix roles in their current
   * organisation: they see the item when their code for at least one listed area is not "—".
   * People without matrix roles keep the allowedRoles behaviour above.
   */
  areas?: string[];
  subItems?: MenuItem[];
}

import { HOME_GALLERY_ROLES } from "@/lib/auth/mediaContentRoles";
import { insightMenuItems } from "@/lib/insights/groups";
import { canOpenAdminPath } from "@/lib/auth/adminRouteAccess";

// ── Shared role sets (keep in sync with lib/auth/adminRouteAccess.ts + middleware) ─

/** Every role that grants any admin-area access */
const ALL_ADMIN = [
  "super-admin",
  "association-admin", "assoc-committee", "assoc-coach", "assoc-selector", "assoc-registrar",
  "media-marketing",
  "club-admin", "club-committee", "coach", "manager", "registrar",
  "umpire", "technical-official", "volunteer", "team-selector",
];

/** Association-level roles (any tier: national / state / city / district) */
const ASSOC_ROLES = [
  "super-admin",
  "association-admin", "assoc-committee", "assoc-coach", "assoc-selector", "assoc-registrar",
  "media-marketing",
];

/** Roles that manage players */
const PLAYER_MGMT = [
  "super-admin",
  "association-admin", "assoc-committee", "assoc-coach", "assoc-selector", "assoc-registrar", "assoc-competition",
  "club-admin", "club-committee", "registrar", "coach", "manager", "team-selector",
];

/** Roles that work with teams */
const TEAM_ROLES = [
  "super-admin",
  "association-admin", "assoc-committee", "assoc-coach", "assoc-selector", "assoc-registrar",
  "club-admin", "coach", "manager", "team-selector",
];

/** Selection / nominations */
const SELECTION_ROLES = [
  "super-admin",
  "association-admin", "assoc-selector", "assoc-coach",
  "club-admin", "team-selector", "coach",
];

/** Roles that manage registrations / memberships */
const REGISTRATION_ROLES = [
  "super-admin",
  "association-admin", "assoc-registrar",
  "club-admin", "registrar",
];

/** Roles with access to financial / fee management */
const FINANCE_ROLES = [
  "super-admin",
  "association-admin", "assoc-committee", "assoc-registrar",
  "club-admin", "club-committee", "registrar",
];

/** Roles that can view reports */
const REPORTING_ROLES = [
  "super-admin",
  "association-admin", "assoc-committee",
  "club-admin", "club-committee", "registrar",
];

/** Roles with access to org settings */
/** Club committees can change branding and the website, but not the drop-down lists. */
const LIST_ROLES = ["super-admin", "association-admin", "assoc-committee", "club-admin", "registrar"];
const CONFIG_ROLES = ["super-admin", "association-admin", "assoc-committee", "club-admin", "club-committee", "registrar"];

const SETTINGS_ROLES = [
  "super-admin",
  "association-admin", "assoc-committee", "media-marketing",
  "club-admin", "club-committee",
];

/** Roles that can see club directory and open club profile / edit (scoped in UI + API). */
/** The club directory is for the association and above. A club's own people never see other clubs; their own club
 *  is "My Club", and its selection policy is "Team selection policy" (both scoped to their own club). */
const CLUBS_ROLES = [
  "super-admin",
  "association-admin",
  "assoc-committee",
  "assoc-coach",
  "assoc-selector",
  "assoc-registrar",
  "assoc-competition",
];

/** Who sees the Associations sidebar block (matches admin route access for /admin/associations). */
const ASSOCIATION_DIRECTORY_ROLES = [
  "super-admin",
  "association-admin",
  "assoc-committee",
  "assoc-coach",
  "assoc-selector",
  "assoc-registrar",
  "assoc-competition",
  "media-marketing",
];

/** Roles that can see staff management */
const STAFF_ROLES = [
  "super-admin",
  "association-admin", "assoc-committee", "assoc-coach",
  "club-admin", "club-committee",
];

/** View/edit team selection policy at the right tier (sidebar rewrites primary link). */
const SELECTION_POLICY_ROLES = [
  "super-admin",
  "association-admin", "assoc-committee", "assoc-coach", "assoc-selector", "assoc-registrar",
  "assoc-competition",
  "media-marketing",
  "club-admin", "club-committee", "registrar", "coach", "manager", "team-selector",
];

/** Who is offered Appoint Roles / Role Holders (the matrix still decides which roles each person may appoint). */
const ROLE_MANAGERS = [
  "super-admin",
  "association-admin", "assoc-committee", "assoc-registrar",
  "club-admin", "club-committee", "registrar",
];

/** Role-approval / expiry management */
const APPROVALS_ROLES = [
  "super-admin",
  "association-admin", "assoc-registrar",
  "club-admin", "registrar",
];

// ── Menu definition ───────────────────────────────────────────────────────────

export const menuConfig: MenuItem[] = [

  // ── Dashboard ────────────────────────────────────────────────────────────────
  {
    label: "Dashboard",
    href: "/admin/dashboard",
    icon: "📊",
    description: "Overview and quick stats",
    color: "from-blue-500 to-blue-600",
    section: "overview",
    allowedRoles: [...ALL_ADMIN, "member", "player", "parent"],
  },

  // ── Teams ────────────────────────────────────────────────────────────────────
  {
    label: "Teams",
    href: "/admin/teams",
    areas: ["teamsSquads"],
    icon: "👥",
    description: "Manage teams and rosters",
    color: "from-sky-500 to-sky-600",
    section: "competition",
    allowedRoles: TEAM_ROLES,
  },
  {
    label: "Training",
    href: "/admin/training",
    areas: ["trainingCoaching"],
    icon: "🏑",
    description: "Training sessions and attendance",
    color: "from-lime-500 to-lime-600",
    section: "competition",
  },
  {
    label: "Injuries",
    href: "/admin/injuries",
    areas: ["medicalInjury"],
    icon: "🩹",
    description: "Injury register and return to play",
    color: "from-rose-400 to-rose-500",
    section: "welfare",
  },
  {
    label: "Incidents",
    href: "/admin/incidents",
    areas: ["childSafetyIncidents"],
    icon: "⚠️",
    description: "Report and manage incidents",
    color: "from-amber-500 to-amber-600",
    section: "welfare",
  },
  {
    label: "Team selection policy",
    href: "/admin/associations/selection-policy",
    icon: "📜",
    description:
      "National, state, metro, and club rules for roster movement, visibility, and approvals",
    color: "from-indigo-500 to-violet-600",
    section: "competition",
    allowedRoles: SELECTION_POLICY_ROLES,
  },
  {
    label: "Draft management",
    href: "/admin/draft",
    icon: "🏑",
    description: "Player draft: rules, ranking, order, picks, trades and contracts",
    color: "from-indigo-500 to-violet-600",
    section: "competition",
    allowedRoles: ["super-admin", "association-admin", "assoc-committee", "assoc-registrar", "assoc-competition", "club-admin", "registrar"],
  },
  {
    label: "Set up an organisation",
    href: "/admin/onboarding",
    icon: "🚀",
    description: "Create an association or club with its branding, web address, first administrator and starting positions",
    color: "from-emerald-500 to-teal-600",
    section: "directory",
    allowedRoles: ["super-admin", "association-admin"],
  },
  {
    label: "League setup",
    href: "/admin/associations",
    icon: "🛠️",
    description:
      "Create club leagues: competition, season, ladder rules, round-robin draw, and fixtures",
    color: "from-emerald-500 to-teal-600",
    section: "competition",
    allowedRoles: [
      "super-admin",
      "association-admin",
      "assoc-committee",
      "assoc-registrar",
      "assoc-competition",
    ],
  },
  {
    label: "Squads",
    href: "/admin/squads",
    icon: "🎯",
    description: "Name a squad of any size, narrow it through trials to the tournament squad, or pick your teams from a training squad each week",
    color: "from-indigo-500 to-blue-600",
    section: "competition",
    allowedRoles: ["super-admin", "association-admin", "assoc-selector", "assoc-committee", "club-admin", "club-committee", "coach", "manager", "team-selector"],
  },
  {
    label: "Match rosters",
    href: "/admin/clubs",
    icon: "📝",
    description: "Pick who plays in each match. Rosters lock 5 minutes before the start.",
    color: "from-emerald-500 to-green-600",
    section: "competition",
    allowedRoles: ["club-admin", "club-committee", "coach", "manager", "team-selector"],
  },
  {
    label: "Competition panel",
    href: "/admin/competition-panel",
    areas: ["fixturesResults", "competitionsGrading"],
    icon: "🏆",
    description:
      "Every competition at a glance: fixtures, results awaiting approval, rosters, events and ladders",
    color: "from-sky-500 to-blue-600",
    section: "competition",
    allowedRoles: [
      "super-admin",
      "association-admin",
      "assoc-committee",
      "assoc-competition",
    ],
  },

  {
    label: "Live scorer",
    href: "/admin/scorer",
    areas: ["fixturesResults"],
    icon: "⏱️",
    description: "Score a match from your phone: goals, assists, cards and penalty corners as they happen",
    color: "from-emerald-500 to-teal-600",
    section: "competition",
    allowedRoles: ["super-admin", "association-admin", "assoc-committee", "assoc-competition", "umpire", "technical-official", "volunteer"],
  },

  {
    label: "Result disputes",
    href: "/admin/result-disputes",
    icon: "⚖️",
    description: "Dispute a result within 7 days, or review and decide the disputes raised against your competitions",
    color: "from-amber-500 to-orange-600",
    section: "competition",
    allowedRoles: ["super-admin", "association-admin", "assoc-competition", "club-admin", "club-committee", "coach", "team-manager"],
  },

  // ── Representative (association-level only) ──────────────────────────────────
  {
    label: "Representative",
    href: "/admin/representative",
    areas: ["pathwaysRepTeams"],
    icon: "📋",
    description: "Manage divisions, representative teams, and rosters",
    color: "from-purple-500 to-purple-600",
    section: "competition",
    allowedRoles: ASSOC_ROLES,
    subItems: [
      {
        label: "All Divisions",
        href: "/admin/representative",
        icon: "👥",
        description: "View all age groups and rep teams",
        allowedRoles: ASSOC_ROLES,
      },
      {
        label: "Nominations",
        href: "/admin/nominations",
        icon: "✋",
        description: "Club player nominations by age group",
        allowedRoles: SELECTION_ROLES,
      },
      {
        label: "Credential Settings",
        href: "/admin/credential-settings",
        icon: "🪜",
        description: "Coach and umpire level ladders, and minimum umpire levels by division and match type",
        allowedRoles: ["super-admin", "association-admin", "assoc-competition"],
      },
      {
        label: "Suspensions",
        href: "/admin/suspensions",
        icon: "🚫",
        description: "Suspensions and tribunal outcomes that block nomination, selection and fixtures",
        allowedRoles: SELECTION_ROLES,
      },
      {
        label: "Credentials",
        href: "/admin/credentials",
        icon: "🎓",
        description: "Coach accreditation, umpire level and safety requirements, verified by the association",
        allowedRoles: SELECTION_ROLES,
      },
      {
        label: "Selection Panel",
        href: "/admin/selection-panel",
        icon: "⚖️",
        description: "Appoint the panel, score nominees and finalise the squad",
        allowedRoles: SELECTION_ROLES,
      },
      {
        label: "Selection Events",
        href: "/admin/selection-events",
        icon: "📋",
        description: "Schedule trials, training and camps and record who attended",
        allowedRoles: SELECTION_ROLES,
      },
      {
        label: "Exemptions",
        href: "/admin/exemptions",
        icon: "🩺",
        description: "Requests to be excused from trials or selection, with private evidence",
        allowedRoles: SELECTION_ROLES,
      },
      {
        label: "Nomination Windows",
        href: "/admin/nomination-windows",
        icon: "🗓️",
        description: "Manage nomination periods for rep teams and positions",
        allowedRoles: [
          "super-admin",
          "association-admin", "assoc-registrar", "assoc-selector",
          "club-admin", "registrar",
        ],
      },
      {
        label: "Ballots",
        href: "/admin/ballots",
        icon: "🗳️",
        description: "View and vote in active ballots",
        allowedRoles: [
          "super-admin",
          "association-admin", "assoc-committee", "assoc-registrar", "assoc-selector",
          "club-admin", "club-committee", "registrar",
        ],
      },
      {
        label: "Tournaments",
        href: "/admin/tournaments",
        icon: "🏆",
        description: "Tournament and competition details",
        allowedRoles: ["super-admin", "association-admin", "assoc-committee", "assoc-registrar"],
      },
      {
        label: "Competition awards",
        href: "/admin/competition-awards",
        icon: "🎖️",
        description:
          "Player of the match, season and tournament honours, labels, and history",
        allowedRoles: [
          "super-admin",
          "association-admin",
          "assoc-committee",
          "assoc-registrar",
          "assoc-competition",
          "assoc-selector",
          "assoc-coach",
        ],
      },
    ],
  },

  // ── Players ──────────────────────────────────────────────────────────────────
  {
    label: "Players",
    href: "/admin/players",
    areas: ["teamsSquads", "membersRegistrations", "memberRegistry"],
    icon: "⭐",
    description: "Player management and nominations",
    color: "from-yellow-500 to-yellow-600",
    section: "competition",
    allowedRoles: PLAYER_MGMT,
    subItems: [
      {
        label: "All Players",
        href: "/admin/players",
        icon: "👥",
        description: "Complete player database",
        allowedRoles: PLAYER_MGMT,
      },
      {
        label: "Add Player",
        href: "/admin/players/new",
        icon: "👤",
        description: "Create a new player profile",
        allowedRoles: REGISTRATION_ROLES,
      },
      { label: "Umpires", href: "/admin/umpires", icon: "🏑", description: "Active umpires and next appointments", allowedRoles: PLAYER_MGMT },
      { label: "Technical Officials", href: "/admin/technical-officials", icon: "📋", description: "Active technical officials and next appointments", allowedRoles: PLAYER_MGMT },
      { label: "Coaches", href: "/admin/coaches", icon: "🎓", description: "Active coaches", allowedRoles: PLAYER_MGMT },
      // Future: /admin/players/history, /admin/players/stats
    ],
  },

  // ── Members ──────────────────────────────────────────────────────────────────
  {
    label: "Members",
    href: "/admin/members",
    areas: ["membersRegistrations", "memberRegistry"],
    icon: "📝",
    description: "Manage club members and registrations",
    color: "from-cyan-500 to-cyan-600",
    section: "directory",
    allowedRoles: [
      "super-admin",
      "association-admin", "assoc-committee", "assoc-coach", "assoc-selector", "assoc-registrar", "assoc-competition",
      "club-admin", "club-committee", "registrar",
    ],
    subItems: [
      {
        label: "All Members",
        href: "/admin/members",
        icon: "📝",
        description: "Member directory",
        allowedRoles: [
          "super-admin",
          "association-admin", "assoc-committee", "assoc-coach", "assoc-selector", "assoc-registrar", "assoc-competition",
          "club-admin", "club-committee", "registrar",
        ],
      },
      {
        label: "Add Member",
        href: "/admin/members/create",
        icon: "➕",
        description: "Register a new member",
        allowedRoles: REGISTRATION_ROLES,
      },
    ],
  },
  {
    label: "Club Registrations",
    href: "/admin/club-registrations",
    areas: ["membersRegistrations"],
    icon: "📋",
    description: "Every member registered with the club, by season",
    color: "from-cyan-500 to-cyan-600",
    section: "directory",
    allowedRoles: [
      "super-admin",
      "association-admin", "assoc-committee", "assoc-registrar",
      "club-admin", "club-committee", "registrar",
    ],
  },
  {
    label: "Association Registrations",
    href: "/admin/association-registrations",
    areas: ["memberRegistry"],
    icon: "📋",
    description: "Every member registered with the association, by season",
    color: "from-cyan-500 to-cyan-600",
    section: "directory",
    allowedRoles: [
      "super-admin",
      "association-admin", "assoc-committee", "assoc-registrar",
    ],
  },

  // ── Associations ─────────────────────────────────────────────────────────────
  {
    label: "Associations",
    href: "/admin/associations",
    icon: "🏛️",
    description: "Association hierarchy and management",
    color: "from-teal-500 to-teal-600",
    section: "directory",
    allowedRoles: ASSOCIATION_DIRECTORY_ROLES,
    subItems: [
      {
        label: "All Associations",
        href: "/admin/associations",
        icon: "🏛️",
        description: "Association directory",
        allowedRoles: ASSOCIATION_DIRECTORY_ROLES,
      },
      {
        label: "Add Association",
        href: "/admin/associations/new",
        icon: "➕",
        description: "Add new association",
        allowedRoles: ["super-admin", "association-admin"],
      },
      {
        label: "Fee Configuration",
        href: "/admin/associations/fees",
        icon: "💰",
        description: "Manage association fees",
        allowedRoles: ["super-admin", "association-admin", "assoc-committee"],
      },
      {
        label: "Positions",
        href: "/admin/associations/positions",
        icon: "👔",
        description: "Association governance positions",
        allowedRoles: ["super-admin", "association-admin", "assoc-committee"],
      },
      {
        label: "Hierarchy",
        href: "/admin/associations/hierarchy",
        icon: "🌳",
        description: "View full association hierarchy",
        allowedRoles: ["super-admin", "association-admin", "assoc-committee"],
      },
      {
        label: "Association selection policy",
        href: "/admin/associations/selection-policy",
        icon: "📜",
        description: "Movement, portal visibility, and roster governance by tier",
        allowedRoles: SELECTION_POLICY_ROLES,
      },
    ],
  },

  // ── Clubs ────────────────────────────────────────────────────────────────────
  {
    label: "Clubs",
    href: "/admin/clubs",
    areas: ["affiliatedClubs", "clubSettings"],
    icon: "🏢",
    description: "Club profiles and management",
    color: "from-indigo-500 to-indigo-600",
    section: "directory",
    allowedRoles: CLUBS_ROLES,
    subItems: [
      {
        label: "All Clubs",
        href: "/admin/clubs",
        icon: "🏢",
        description: "Club directory",
        allowedRoles: CLUBS_ROLES,
      },
      {
        label: "Add Club",
        href: "/admin/clubs/new",
        icon: "➕",
        description: "Register a new club",
        allowedRoles: ["super-admin", "association-admin"],
      },
      {
        label: "Club selection policy",
        href: "/admin/clubs/selection-policy",
        icon: "📜",
        description: "Club-level overrides on parent association rules",
        allowedRoles: ["super-admin", "association-admin", "assoc-committee", "assoc-coach", "assoc-selector", "assoc-registrar", "assoc-competition"],
      },
      // Future: /admin/clubs/profiles, /admin/clubs/stats
    ],
  },

  // ── Finance / Fees ───────────────────────────────────────────────────────────
  {
    label: "Fees",
    href: "/admin/fees",
    areas: ["financeFees", "financeFeesLevies"],
    icon: "💵",
    description: "Fee management for your scope, including representative nomination fees",
    color: "from-green-500 to-green-600",
    section: "finance",
    allowedRoles: FINANCE_ROLES,
  },
  {
    label: "Financials",
    href: "/admin/associations",
    areas: ["financeFees", "financeFeesLevies"],
    icon: "🧾",
    description: "Chart of accounts and income/expense ledgers",
    color: "from-emerald-600 to-emerald-700",
    section: "finance",
    allowedRoles: [
      "super-admin",
      "association-admin",
      "assoc-committee",
      "assoc-registrar",
    ],
  },
  {
    label: "Books, budget and GST",
    href: "/admin/books",
    areas: ["financeFees", "financeFeesLevies"],
    icon: "📒",
    description: "Profit and loss against budget, BAS figures, manual income and expenses, and a file for Xero",
    color: "from-emerald-500 to-emerald-600",
    section: "finance",
    allowedRoles: FINANCE_ROLES,
  },
  {
    label: "Shop and tickets",
    href: "/admin/shop",
    areas: ["financeFees", "financeFeesLevies"],
    icon: "🛍️",
    description: "Sell merchandise and event tickets, with sizes, stock, early-bird and member prices",
    color: "from-pink-500 to-rose-500",
    section: "content",
    allowedRoles: FINANCE_ROLES,
  },
  {
    label: "Team Tournament Fees",
    href: "/admin/team-tournaments",
    areas: ["financeFees", "financeFeesLevies"],
    icon: "🏆",
    description: "Manage team entries, cost breakdowns, and per-member allocations",
    color: "from-violet-500 to-violet-600",
    section: "finance",
    allowedRoles: [
      "super-admin",
      "association-admin", "assoc-registrar",
      "club-admin", "registrar",
    ],
  },

  // ── Role management ──────────────────────────────────────────────────────────
  {
    label: "Disciplinary Register",
    href: "/admin/disciplinary-register",
    icon: "🔒",
    description: "Restricted: President, Secretary and Member Protection Officer. Findings, ineligibility and disclosures",
    color: "from-slate-600 to-slate-700",
    section: "governance",
    allowedRoles: ROLE_MANAGERS,
    areas: ["usersRoles"],
  },
  {
    label: "Appoint Team Roles",
    href: "/admin/role-appointments",
    icon: "🪪",
    description: "Invite members to coaching, management, match-day and other roles (committee positions come from meetings)",
    color: "from-teal-500 to-teal-600",
    section: "governance",
    allowedRoles: ROLE_MANAGERS,
    areas: ["usersRoles"],
  },
  {
    label: "Meetings & Elections",
    href: "/admin/meetings",
    icon: "🗳️",
    description: "Call an AGM or special meeting, take nominations, check eligibility and declare results",
    color: "from-teal-500 to-teal-600",
    section: "governance",
    allowedRoles: ROLE_MANAGERS,
    areas: ["usersRoles"],
  },
  {
    label: "Role Holders",
    href: "/admin/role-holders",
    icon: "👥",
    description: "See who holds which role, change what it covers, or end it",
    color: "from-teal-500 to-teal-600",
    section: "governance",
    allowedRoles: ROLE_MANAGERS,
    areas: ["usersRoles"],
  },
  {
    label: "Page speed",
    href: "/admin/page-speed",
    icon: "⚡",
    description: "How fast pages feel to real visitors, against the speed budget",
    color: "from-amber-500 to-amber-600",
    section: "governance",
    allowedRoles: ["super-admin"],
  },
  {
    label: "Retention schedule",
    href: "/admin/retention",
    icon: "🗓️",
    description: "What is kept, for how long, and how it is cleared",
    color: "from-slate-600 to-slate-700",
    section: "governance",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "registrar"],
  },
  {
    label: "System health",
    href: "/admin/system-health",
    icon: "🩺",
    description: "Whether the live site is set up properly: database, email, files, daily jobs and keys",
    color: "from-slate-600 to-slate-700",
    section: "platform",
    allowedRoles: ["super-admin"],
  },
  {
    label: "Privacy Requests",
    href: "/admin/privacy-requests",
    icon: "🔐",
    description: "Copies of data, corrections, erasure and opt-outs, with the 30-day clock",
    color: "from-slate-600 to-slate-700",
    section: "governance",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "registrar"],
    areas: ["usersRoles"],
  },
  {
    label: "Safety Protections",
    href: "/admin/member-protection",
    icon: "🛡️",
    description: "Confirm members' safety protections and decide requests to switch them off",
    color: "from-red-600 to-red-700",
    section: "welfare",
    allowedRoles: ["super-admin", "association-admin"],
    areas: ["usersRoles"],
  },
  {
    label: "Data Breach Register",
    href: "/admin/privacy-incidents",
    icon: "🚨",
    description: "Record and manage a data breach, with the 30-day assessment and 72-hour notice clocks",
    color: "from-red-600 to-red-700",
    section: "governance",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "registrar", "assoc-registrar"],
    areas: ["usersRoles"],
  },
  {
    label: "Change History",
    href: "/admin/audit",
    icon: "🕑",
    description: "Who changed what and when, for your organisation",
    color: "from-slate-600 to-slate-700",
    section: "governance",
    allowedRoles: ["super-admin", "association-admin", "club-admin"],
    areas: ["usersRoles"],
  },
  {
    label: "Export Log",
    href: "/admin/export-log",
    icon: "📤",
    description: "Who downloaded which report or data file, and when, for your organisation",
    color: "from-slate-600 to-slate-700",
    section: "governance",
    allowedRoles: ["super-admin", "association-admin", "club-admin"],
    areas: ["usersRoles"],
  },
  {
    label: "Role Approvals",
    href: "/admin/role-requests",
    areas: ["usersRoles"],
    icon: "✅",
    description: "Approve or reject role assignment requests",
    color: "from-amber-500 to-amber-600",
    section: "governance",
    allowedRoles: APPROVALS_ROLES,
  },
  {
    label: "Role Expiry",
    href: "/admin/role-expiry",
    areas: ["usersRoles"],
    icon: "⏳",
    description: "Monitor expiring roles and run seasonal cleanup",
    color: "from-red-500 to-red-600",
    section: "governance",
    allowedRoles: [
      "super-admin",
      "association-admin",
      "club-admin", "registrar",
    ],
  },

  // ── Events / Calendar ────────────────────────────────────────────────────────
  {
    label: "Events",
    href: "/admin/events",
    areas: ["venuesEvents"],
    icon: "📅",
    description: "Create and manage events for associations, clubs, and teams",
    color: "from-orange-500 to-amber-500",
    section: "content",
    allowedRoles: [
      "super-admin",
      "association-admin", "assoc-committee", "media-marketing",
      "club-admin", "club-committee",
    ],
    subItems: [
      {
        label: "All Events",
        href: "/admin/events",
        icon: "📅",
        description: "View and manage all events",
        allowedRoles: [
          "super-admin",
          "association-admin", "assoc-committee", "media-marketing",
          "club-admin", "club-committee",
        ],
      },
      {
        label: "New Event",
        href: "/admin/events/create",
        icon: "➕",
        description: "Create a new event",
        allowedRoles: [
          "super-admin",
          "association-admin", "assoc-committee", "media-marketing",
          "club-admin", "club-committee",
        ],
      },
    ],
  },

  // ── News / Media ─────────────────────────────────────────────────────────────
  {
    label: "News & Media",
    href: "/admin/news",
    icon: "📰",
    description: "News articles, media, and announcements",
    color: "from-pink-500 to-rose-500",
    section: "content",
    allowedRoles: [
      "super-admin",
      "association-admin", "assoc-committee", "media-marketing",
      "club-admin", "club-committee",
    ],    areas: ["commsMedia"],
  },
  {
    label: "Home page gallery",
    href: "/admin/settings/home-gallery",
    icon: "🖼️",
    description: "Photos for the public home page carousel",
    color: "from-violet-500 to-indigo-600",
    section: "content",
    allowedRoles: HOME_GALLERY_ROLES,
  },

  // ── Reports & Analytics ──────────────────────────────────────────────────────
  {
    label: "Announcements",
    href: "/admin/announcements",
    areas: ["commsMedia"],
    icon: "📣",
    description: "Write messages for your members, club, association or everyone",
    color: "from-fuchsia-500 to-fuchsia-600",
    section: "content",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee", "media-marketing"],
  },
  {
    label: "Surveys",
    href: "/admin/surveys",
    icon: "📊",
    description: "Ask teams, clubs, associations or everyone: competitions, events, performance or a decision",
    color: "from-teal-500 to-teal-600",
    section: "content",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee", "coach", "manager"],
  },
  {
    label: "Delivery log",
    href: "/admin/deliveries",
    areas: ["reportsExports"],
    icon: "📬",
    description: "What notifications reached members, and who they failed for",
    color: "from-sky-500 to-sky-600",
    section: "reporting",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee", "registrar"],
  },
  {
    label: "Website pages",
    href: "/admin/configuration/go/website",
    areas: ["commsMedia"],
    icon: "📄",
    description: "Every page of your public website: edit the text, pictures and videos, and add buttons such as History",
    color: "from-indigo-500 to-indigo-600",
    section: "content",
    allowedRoles: ["super-admin", "association-admin", "assoc-committee", "club-admin", "club-committee"],
  },
  {
    label: "Social pages",
    href: "/admin/social",
    areas: ["commsMedia"],
    icon: "🌐",
    description: "Post to your Facebook page: nominations, announcements, news",
    color: "from-blue-500 to-blue-600",
    section: "content",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee", "media-marketing"],
  },
  {
    label: "Club health",
    href: "/admin/club-health",
    areas: ["reportsExports"],
    icon: "🩺",
    description: "Compliance and data-quality checks: safety credentials, guardian consent, privacy requests, breaches, missing details",
    color: "from-emerald-500 to-emerald-600",
    section: "reporting",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee", "registrar"],
  },
  {
    label: "Reports",
    href: "/admin/reports",
    areas: ["reportsExports"],
    icon: "📈",
    description: "Member counts, gender/age breakdowns, historic trends and more",
    color: "from-teal-500 to-teal-600",
    section: "reporting",
    allowedRoles: REPORTING_ROLES,
    subItems: [
      { label: "Member Analytics",  href: "/admin/reports",                   icon: "👥", description: "Total members, players, roles by gender & age group", allowedRoles: REPORTING_ROLES },
      { label: "Committee Reports", href: "/admin/committee-reports",         icon: "📊", description: "Registration trends, retention, participation by age and gender, officials, schools", allowedRoles: REPORTING_ROLES },
      { label: "By Association",    href: "/admin/reports?scope=association",  icon: "🏛️", description: "Member breakdown per association",                   allowedRoles: ["super-admin","association-admin","assoc-committee"] },
      { label: "By Club",           href: "/admin/reports?scope=club",         icon: "🏢", description: "Member breakdown per club",                          allowedRoles: REPORTING_ROLES },
      { label: "Historic Trends",   href: "/admin/reports?view=historic",      icon: "📉", description: "Year-on-year growth and membership trends",           allowedRoles: REPORTING_ROLES },
    ],
  },

  {
    label: "Insights and reports",
    href: "/admin/insights",
    areas: ["reportsExports", "financeFees", "financeFeesLevies"],
    icon: "📑",
    description: "Sales, money by purpose, club league table and member counts by year, gender and age, saved to an archive and downloadable for the AGM",
    color: "from-teal-500 to-cyan-600",
    section: "reporting",
    allowedRoles: ["super-admin", "association-admin", "assoc-committee", "assoc-registrar", "club-admin", "club-committee", "registrar"],
    // The reports, grouped (money, people, competition, officials, safety, communications, saved)
    subItems: insightMenuItems().map((i) => ({ ...i, allowedRoles: ["super-admin", "association-admin", "assoc-committee", "assoc-registrar", "club-admin", "club-committee", "registrar"] })),
  },

  // ── Bulk Import ──────────────────────────────────────────────────────────────
  {
    label: "Bulk Import",
    href: "/admin/bulk-import",
    icon: "📥",
    description: "Bulk upload clubs, associations, members, users, teams and more",
    color: "from-emerald-500 to-emerald-600",
    section: "reporting",
    allowedRoles: [
      "super-admin",
      "association-admin",
      "club-admin",
      "assoc-committee",
      "assoc-coach",
      "assoc-selector",
      "assoc-registrar",
      "assoc-competition",
      "media-marketing",
      "registrar",
      "team-selector",
    ],
    subItems: [
      { label: "Members",      href: "/admin/bulk-import?tab=members",      icon: "📝", description: "Upload members via CSV/Excel",       allowedRoles: ["super-admin", "association-admin", "club-admin", "assoc-registrar"] },
      { label: "Players",      href: "/admin/bulk-import?tab=players",      icon: "⭐", description: "Upload players via CSV/Excel",        allowedRoles: ["super-admin", "association-admin", "club-admin", "assoc-registrar"] },
      { label: "Users",        href: "/admin/bulk-import?tab=users",        icon: "👤", description: "Upload user accounts via CSV/Excel",  allowedRoles: ["super-admin", "association-admin", "assoc-committee"] },
      { label: "Clubs",        href: "/admin/bulk-import?tab=clubs",        icon: "🏢", description: "Upload clubs via CSV/Excel",          allowedRoles: ["super-admin", "association-admin"] },
      { label: "Associations", href: "/admin/bulk-import?tab=associations", icon: "🏛️", description: "Upload associations via CSV/Excel",   allowedRoles: ["super-admin"] },
      { label: "Teams",        href: "/admin/bulk-import?tab=teams",        icon: "👥", description: "Upload club teams via CSV/Excel",     allowedRoles: ["super-admin", "association-admin", "club-admin"] },
      { label: "Rep Teams",    href: "/admin/bulk-import?tab=rep-teams",    icon: "🏆", description: "Upload representative teams",         allowedRoles: ["super-admin", "association-admin", "assoc-selector"] },
      { label: "Assoc. regs",  href: "/admin/bulk-import?tab=association-registrations", icon: "📇", description: "Association registrations CSV", allowedRoles: ["super-admin", "association-admin", "assoc-registrar"] },
      { label: "Club regs",    href: "/admin/bulk-import?tab=club-registrations", icon: "📋", description: "Club registrations CSV", allowedRoles: ["super-admin", "association-admin", "club-admin", "assoc-registrar", "registrar"] },
      { label: "League venues", href: "/admin/bulk-import?tab=league-venues", icon: "🏟️", description: "Season competition venues", allowedRoles: ["super-admin", "association-admin", "assoc-competition"] },
      { label: "Tournaments",  href: "/admin/bulk-import?tab=tournaments", icon: "🎖️", description: "Tournament definitions", allowedRoles: ["super-admin", "association-admin", "assoc-competition"] },
      { label: "Tourn. fixtures", href: "/admin/bulk-import?tab=tournament-fixtures", icon: "📅", description: "Tournament draw rows", allowedRoles: ["super-admin", "association-admin", "assoc-competition"] },
      { label: "Tourn. results", href: "/admin/bulk-import?tab=tournament-results", icon: "🏑", description: "Tournament scores", allowedRoles: ["super-admin", "association-admin", "assoc-competition"] },
      { label: "League results", href: "/admin/bulk-import?tab=league-fixture-results", icon: "📊", description: "League fixture scores", allowedRoles: ["super-admin", "association-admin", "assoc-competition"] },
      { label: "Awards",       href: "/admin/bulk-import?tab=competition-awards", icon: "🌟", description: "League / tournament awards", allowedRoles: ["super-admin", "association-admin", "assoc-competition"] },
      { label: "Nominations",  href: "/admin/bulk-import?tab=nominations", icon: "🗳️", description: "Rep nomination rows", allowedRoles: ["super-admin", "association-admin", "assoc-selector", "team-selector"] },
      { label: "Fees JSON",    href: "/admin/bulk-import?tab=fees", icon: "💳", description: "Replace fees config JSON", allowedRoles: ["super-admin", "association-admin", "club-admin", "assoc-committee", "club-committee"] },
      { label: "Tourn. fees",  href: "/admin/bulk-import?tab=tournament-fees", icon: "🧾", description: "Team tournament fee lines", allowedRoles: ["super-admin", "association-admin", "assoc-registrar", "assoc-competition"] },
      { label: "News",         href: "/admin/bulk-import?tab=news", icon: "📰", description: "Tenant news posts", allowedRoles: ["super-admin", "association-admin", "club-admin"] },
    ],
  },

  // ── My personal pages (all authenticated users) ──────────────────────────────
  {
    label: "My Registration",
    href: "/admin/my-registration",
    icon: "🪪",
    description: "Your registrations, fees, teams and history",
    color: "from-amber-400 to-amber-500",
    section: "personal",
  },
  {
    label: "My Details",
    href: "/admin/my-profile",
    icon: "✏️",
    description: "View and update your own contact, address and emergency details",
    color: "from-sky-400 to-sky-500",
    section: "personal",
  },
  {
    label: "My Privacy",
    href: "/admin/my-privacy",
    icon: "🔐",
    description: "Download your information, correct it, stop marketing or ask for deletion",
    color: "from-sky-400 to-sky-500",
    section: "personal",
  },
  {
    label: "Transfers",
    href: "/admin/transfers",
    icon: "🔁",
    description: "Move to another club, or accept, release and clear transfers for your club or association",
    color: "from-sky-400 to-sky-500",
    section: "participation",
  },
  {
    label: "Player pool",
    href: "/admin/player-pool",
    icon: "🏑",
    description: "Offer a player to other associations by age group, or ask for a player for a tournament",
    color: "from-sky-400 to-sky-500",
    section: "participation",
  },
  {
    label: "Selection Appeals",
    href: "/admin/selection-appeals",
    icon: "⚖️",
    description: "Appeal a selection decision, or decide appeals as someone not involved in the selection",
    color: "from-sky-400 to-sky-500",
    section: "participation",
  },
  {
    label: "Nominations",
    href: "/admin/nominate",
    icon: "🙋",
    description: "What you've been nominated for, and nominate for teams and positions",
    color: "from-yellow-400 to-yellow-500",
    section: "participation",
  },
  {
    label: "Role Requests",
    href: "/admin/my-registrations",
    icon: "🎫",
    description: "Apply for extra roles (coach, umpire, official…)",
    color: "from-amber-400 to-amber-500",
    section: "participation",
  },
  {
    label: "Following",
    href: "/admin/following",
    icon: "⭐",
    description: "Live goals and results for the teams, matches, competitions and players you follow",
    color: "from-yellow-400 to-yellow-500",
    section: "personal",
    liveBadge: "following",
  },
  {
    label: "Chat",
    href: "/admin/chat",
    icon: "💬",
    description: "Team and club chats, with emoji, stickers and links",
    color: "from-violet-400 to-violet-500",
    section: "personal",
    liveBadge: "chat",
  },
  {
    label: "Notifications",
    href: "/admin/notifications",
    icon: "🔔",
    description: "Upcoming matches, deadlines and events, and what you want to hear about",
    color: "from-red-400 to-red-500",
    section: "personal",
  },
  {
    label: "My Meetings",
    href: "/admin/my-meetings",
    icon: "📣",
    description: "AGMs and special meetings: reply, add to your calendar and nominate",
    color: "from-teal-400 to-teal-500",
    section: "participation",
  },
  {
    label: "My Appointments",
    href: "/admin/my-appointments",
    icon: "🎖️",
    description: "The roles you hold, past roles and invitations to you",
    color: "from-teal-400 to-teal-500",
    section: "participation",
  },
  {
    label: "My Duties",
    href: "/admin/my-duties",
    icon: "📋",
    description: "Matches you're appointed to, with accept and decline",
    color: "from-emerald-400 to-emerald-500",
    section: "participation",
  },
  {
    label: "Match reports",
    href: "/my-umpiring",
    icon: "📝",
    description: "Write your match reports and read the feedback from your mentors",
    color: "from-emerald-400 to-emerald-500",
    section: "participation",
    allowedRoles: ["umpire", "technical-official"],
  },
  {
    label: "My Pay",
    href: "/admin/my-pay",
    icon: "💵",
    description: "What you've been paid, what's pending and what's still to be worked",
    color: "from-lime-400 to-lime-500",
    section: "participation",
  },
  {
    label: "My Surveys",
    href: "/admin/my-surveys",
    icon: "📝",
    description: "Surveys from your team, club or association waiting for your answer",
    color: "from-teal-400 to-teal-500",
    section: "participation",
  },
  {
    label: "Squad availability",
    href: "/admin/team-availability",
    icon: "🙋",
    description: "Ask your squad who can play, with one-tap answers and automatic reminders",
    color: "from-emerald-500 to-emerald-600",
    section: "competition",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee", "coach", "manager", "team-selector"],
  },
  {
    label: "Volunteer shifts",
    href: "/admin/volunteer-shifts",
    icon: "🧑‍🍳",
    description: "Canteen, scoring and ground set-up shifts: sign-ups, swaps and reminders",
    color: "from-orange-400 to-orange-500",
    section: "directory",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee"],
  },
  {
    label: "My Shifts",
    href: "/admin/my-shifts",
    icon: "🙌",
    description: "Sign up for canteen, scoring and set-up, and swap if you can't make it",
    color: "from-orange-300 to-orange-400",
    section: "participation",
  },
  {
    label: "Sponsor reports",
    href: "/admin/sponsor-report",
    icon: "🤝",
    description: "How often each sponsor's logo was shown and clicked, with a report to send them",
    color: "from-emerald-500 to-emerald-600",
    section: "content",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee"],
  },
  {
    label: "Year-end lock",
    href: "/admin/season-locks",
    icon: "🔒",
    description: "Optionally close a season to registrations, results and fee changes, on your own date",
    color: "from-slate-500 to-slate-600",
    section: "competition",
    allowedRoles: ["super-admin", "association-admin", "club-admin"],
  },
  {
    label: "Reported problems",
    href: "/admin/problem-reports",
    icon: "🛟",
    description: "What people reported as broken or wrong, with the page they were on",
    color: "from-rose-500 to-rose-600",
    section: "platform",
    allowedRoles: ["super-admin", "association-admin", "club-admin"],
  },
  {
    label: "Sponsor bookings",
    href: "/admin/sponsor-bookings",
    icon: "📅",
    description: "Who is booked, for which dates and where, and how much of the deal has been delivered",
    color: "from-emerald-500 to-emerald-600",
    section: "content",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee", "media-marketing"],
  },
  {
    label: "Match votes",
    href: "/admin/match-votes",
    icon: "🗳️",
    description: "Player-of-the-match votes for your teams: progress, ties and the season leaderboard",
    color: "from-amber-400 to-amber-500",
    section: "competition",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee", "coach", "manager"],
  },
  {
    label: "Competition votes",
    href: "/admin/competition-votes",
    icon: "📈",
    description: "Team and umpire votes added up across the competition: player of the season",
    color: "from-amber-500 to-amber-600",
    section: "competition",
    allowedRoles: ["super-admin", "association-admin", "assoc-committee", "assoc-competition"],
  },
  {
    label: "Manage season awards",
    href: "/admin/awards",
    icon: "🏆",
    description: "Set up end-of-season awards, open nominations, choose and announce the winners",
    color: "from-amber-500 to-orange-500",
    section: "competition",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee"],
  },
  {
    label: "Calendar Sync",
    href: "/admin/my-calendar",
    icon: "📅",
    description: "Put your matches and training (and your children's) in Google, Apple or Outlook calendar",
    color: "from-sky-400 to-sky-500",
    section: "personal",
  },
  {
    label: "My Votes",
    href: "/admin/my-votes",
    icon: "🗳️",
    description: "Vote for your player of the match after each game",
    color: "from-amber-300 to-amber-400",
    section: "participation",
  },
  {
    label: "Team entries",
    href: "/admin/team-entries",
    icon: "📝",
    description: "Enter your teams in your association's competitions",
    color: "from-indigo-500 to-indigo-600",
    section: "competition",
    allowedRoles: ["club-admin", "club-committee"],
  },
  {
    label: "Club fixtures and results",
    href: "/admin/club-fixtures",
    icon: "🗓️",
    description: "Every team's coming matches and recent scores",
    color: "from-indigo-500 to-indigo-600",
    section: "competition",
    allowedRoles: ["club-admin", "club-committee", "coach", "manager", "team-selector"],
  },
  {
    label: "Season Awards",
    href: "/admin/season-awards",
    icon: "🏆",
    description: "Nominate people for the club's end-of-season awards and see the winners",
    color: "from-amber-400 to-orange-400",
    section: "participation",
  },
  {
    label: "Treasurer's summary",
    href: "/admin/finance-summary",
    areas: ["financeFees", "financeFeesLevies"],
    icon: "💰",
    description: "Billed, collected and overdue fees, payment plans and family discounts",
    color: "from-emerald-500 to-emerald-600",
    section: "finance",
    allowedRoles: ["super-admin", "association-admin", "club-admin", "club-committee", "registrar"],
  },
  {
    label: "My Availability",
    href: "/admin/my-availability",
    icon: "🗓️",
    description: "Tell your club when you can't make it",
    color: "from-sky-400 to-sky-500",
    section: "participation",
  },
  {
    label: "Player Draft",
    href: "/admin/my-draft",
    icon: "🏑",
    description: "Enter the draft, see your rank, and manage your pick or contract",
    color: "from-indigo-400 to-indigo-500",
    section: "participation",
  },
  {
    label: "Concerns and Cases",
    href: "/admin/integrity-cases",
    icon: "⚖️",
    description: "Concerns you've raised, and cases you manage, investigate or sit on",
    color: "from-slate-600 to-slate-700",
    section: "welfare",
  },
  {
    label: "My Children",
    href: "/admin/my-children",
    icon: "👨‍👩‍👧",
    description: "People you're a parent/guardian of",
    color: "from-pink-400 to-pink-500",
    section: "personal",
  },
  {
    label: "Family Account",
    href: "/admin/family-account",
    icon: "🏠",
    description: "You and your children in one place: clubs, teams, fees, next match and what needs your answer",
    color: "from-pink-400 to-pink-500",
    section: "personal",
  },
  {
    label: "Guardian Approvals",
    href: "/admin/guardian-approvals",
    icon: "✅",
    description: "Approve roles your children have been asked to take",
    color: "from-teal-400 to-teal-500",
    section: "personal",
  },
  {
    label: "My Fees & Payments",
    href: "/admin/my-fees",
    icon: "💳",
    description: "View outstanding and paid fees across all levels",
    color: "from-indigo-400 to-indigo-500",
    section: "personal",
  },

  {
    label: "Training outbox",
    href: "/admin/training-outbox",
    icon: "📬",
    description: "Emails, texts and notifications captured instead of sent while the app runs as the training site",
    color: "from-amber-500 to-orange-500",
    section: "platform",
    allowedRoles: ["super-admin"],
  },

  // ── Logins & access: administrators at every level manage the logins below them ────────────────
  {
    label: "Logins & Access",
    href: "/admin/accounts",
    icon: "🔑",
    description: "Reset passwords, restrict, disable or remove logins below you; link logins to members; sign-in activity",
    color: "from-pink-500 to-pink-600",
    section: "governance",
    allowedRoles: ["super-admin", "association-admin", "club-admin"],
  },
  {
    label: "Administrator handover",
    href: "/admin/admin-handover",
    icon: "🤝",
    description: "Hand an organisation's administrator login to someone else, with a checklist to hand back keys, bank access and records",
    color: "from-pink-500 to-pink-600",
    section: "governance",
    allowedRoles: ["super-admin", "association-admin", "club-admin"],
  },

  // ── Central umpire payments (super-admin only) ───────────────────────────────────────────────
  {
    label: "Central umpire payments",
    href: "/admin/umpire-payments",
    icon: "💸",
    description: "What every umpire is owed across associations that pay centrally; payout batches and payment files",
    color: "from-emerald-500 to-green-600",
    section: "platform",
    allowedRoles: ["super-admin"],
  },

  // ── Users (super-admin only) ─────────────────────────────────────────────────
  {
    label: "Users",
    href: "/admin/users",
    icon: "👥",
    description: "Admin user accounts and permissions",
    color: "from-pink-500 to-pink-600",
    section: "platform",
    allowedRoles: ["super-admin"],
    // Sub-items (users/roles, users/activity) to be built
  },

  // ── Configuration: three tidy groups (Lists, Club Config, Fees) ─────────────
  {
    label: "Lists",
    href: "/admin/configuration/lists",
    icon: "🗂️",
    description: "Every drop-down list: gender, salutation, relationship, state, membership types and roles, insurers",
    color: "from-violet-500 to-violet-600",
    section: "platform",
    allowedRoles: LIST_ROLES,
    subItems: [
      ...["salutation:Salutation:🎩", "gender:Gender:👤", "relationship:Relationship:❤️", "state:State:📍", "membershipType:Membership type:🎫", "membershipStatus:Membership status:✅", "insurer:Insurance provider:🩺"].map((x) => {
        const [key, label, icon] = x.split(":");
        return { label, href: `/admin/categories?list=${key}`, icon, description: `${label} options`, allowedRoles: LIST_ROLES };
      }),
      { label: "Membership role", href: "/admin/configuration/roles", icon: "🏑", description: "Every role with its scope, access matrix and responsibilities", allowedRoles: LIST_ROLES },
      { label: "Committee positions", href: "/admin/settings/committee-positions", icon: "👔", description: "Committee role positions", allowedRoles: ["super-admin", "association-admin", "assoc-committee"] },
      { label: "Platform defaults", href: "/admin/categories?list=gender&clubId=platform", icon: "🌐", description: "The starting lists every club and association begins with (super administrator)", allowedRoles: ["super-admin"] },
    ],
  },
  {
    label: "Club Config",
    href: "/admin/configuration/club",
    icon: "🎨",
    description: "Branding (colours, logo, name), website, home-page gallery",
    color: "from-sky-500 to-sky-600",
    section: "platform",
    allowedRoles: CONFIG_ROLES,
    subItems: [
      { label: "Branding", href: "/admin/configuration/go/branding", icon: "🎨", description: "Colours, logo and name", allowedRoles: CONFIG_ROLES },
      { label: "Website", href: "/admin/configuration/go/website", icon: "🌐", description: "Header, menu names, pages and sponsors", allowedRoles: ["super-admin", "association-admin", "assoc-committee", "club-admin", "club-committee"] },
      { label: "Home page gallery", href: "/admin/settings/home-gallery", icon: "🖼️", description: "Pictures on the public home page", allowedRoles: HOME_GALLERY_ROLES },
    ],
  },
  {
    label: "Fee Config",
    href: "/admin/configuration/fees",
    icon: "💵",
    description: "All fees and costs charged to players and members, by division",
    color: "from-green-500 to-green-600",
    section: "platform",
    allowedRoles: FINANCE_ROLES,
    subItems: [
      { label: "Fee schedule", href: "/admin/configuration/go/fee-schedule", icon: "💰", description: "What each kind of member pays", allowedRoles: FINANCE_ROLES },
      { label: "Fee categories", href: "/admin/settings/fee-categories", icon: "🏷️", description: "Fee category types", allowedRoles: SETTINGS_ROLES },
      { label: "Representative fees", href: "/admin/fees", icon: "🏆", description: "Representative nomination fees and payments, set by the association", allowedRoles: ["super-admin", "association-admin", "assoc-committee", "assoc-registrar"] },
    ],
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Get main items (no subItems) for use as dashboard tiles */
export function getDashboardTiles(): MenuItem[] {
  return menuConfig.filter((item) => !item.subItems && item.color);
}

/** Get all top-level items — alias used by dashboard */
export function getMainMenuItems(): MenuItem[] {
  return menuConfig;
}

/** Find a menu item by label */
export function findMenuItem(label: string): MenuItem | undefined {
  return menuConfig.find((m) => m.label === label);
}

/**
 * Filter menu items visible to a given role (and optionally a set of scoped roles).
 * super-admin always sees everything.
 */
export function filterMenuForRole(role: string, scopedRoles: string[] = []): MenuItem[] {
  const allRoles = new Set([role, ...scopedRoles]);
  if (allRoles.has("super-admin")) return menuConfig;

  const roleList = [...allRoles];
  // An entry shows only if its roles allow it AND the page itself would open for them, so the menu can never
  // offer a link the route rules refuse. Section headers without a page (href "#") are left to allowedRoles.
  const opens = (href: string) =>
    !href || href === "#" || /^https?:/.test(href) || canOpenAdminPath(href.split("?")[0], roleList);
  const visible = (it: MenuItem) =>
    (!it.allowedRoles || it.allowedRoles.length === 0 || it.allowedRoles.some((r) => allRoles.has(r))) &&
    opens(it.href);

  return menuConfig
    .filter((item) => (item.subItems?.length ? !item.allowedRoles?.length || item.allowedRoles.some((r) => allRoles.has(r)) : visible(item)))
    .map((item) => {
      if (!item.subItems) return item;
      const subItems = item.subItems.filter(visible);
      // A group whose own page is closed to this person links to its first open page instead.
      const href = opens(item.href) || subItems.length === 0 ? item.href : subItems[0].href;
      return { ...item, href, subItems };
    })
    .filter((item) => !item.subItems || item.subItems.length > 0);
}
