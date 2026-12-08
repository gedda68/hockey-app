// The public site's menu, shared by the top bar and the association portal's left-hand Menu panel.

export interface NavLink { name: string; href: string }
export interface NavGroup { label: string; links: NavLink[] }
export interface PublicNavItem { name: string; icon: "calendar" | "play" | "users" | "phone"; href?: string; groups?: NavGroup[] }

// Few top-level buttons; related pages sit in labelled groups inside each dropdown
export const PUBLIC_NAV: PublicNavItem[] = [
  {
    name: "Competitions",
    icon: "calendar",
    groups: [
      { label: "Compete", links: [
        { name: "Competitions", href: "/competitions" },
        { name: "Leagues", href: "/competitions/leagues" },
        { name: "Tournaments", href: "/tournaments" },
        { name: "Awards", href: "/competitions/awards" },
      ] },
      { label: "Results & fixtures", links: [
        { name: "Matches", href: "/competitions/matches" },
        { name: "Ladder", href: "/competitions/standings" },
        { name: "Calendar", href: "/competitions/events" },
        { name: "Statistics", href: "/competitions/statistics" },
      ] },
      { label: "Find", links: [
        { name: "News", href: "/news" },
        { name: "Search", href: "/search" },
      ] },
    ],
  },
  {
    name: "Play",
    icon: "play",
    groups: [
      { label: "Get playing", links: [{ name: "Play Hockey", href: "/play" }] },
      { label: "Pathways", links: [{ name: "Representative", href: "/representative" }] },
    ],
  },
  {
    name: "Officials",
    icon: "users",
    groups: [
      { label: "Umpires & officials", links: [
        { name: "Officials", href: "/officials" },
        { name: "Umpire allocations", href: "/competitions/officials" },
      ] },
    ],
  },
  { name: "Contact", href: "/contact", icon: "phone" },
];
