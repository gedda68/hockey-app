// The association portal's left-hand Menu: top-level entries with optional sub-menu items, shared by every page.

export type PortalMenuIcon = "trophy" | "users" | "calendar" | "chart" | "shield" | "play" | "whistle" | "news" | "phone" | "search";
export interface PortalMenuChild { label: string; href: string }
export interface PortalMenuItem { label: string; desc?: string; icon: PortalMenuIcon; href: string; children?: PortalMenuChild[] }

/** `clubsHref` is where the clubs directory lives for this portal. */
export function portalMenu(clubsHref: string): PortalMenuItem[] {
  return [
    {
      label: "Competitions", desc: "Fixtures, ladders, awards", icon: "trophy", href: "/competitions",
      children: [
        { label: "Matches", href: "/competitions/matches" },
        { label: "Ladder", href: "/competitions/standings" },
        { label: "This round", href: "/competitions/this-round" },
        { label: "Leagues", href: "/competitions/leagues" },
        { label: "Calendar", href: "/competitions/events" },
        { label: "Statistics", href: "/competitions/statistics" },
        { label: "Awards", href: "/competitions/awards" },
      ],
    },
    {
      label: "Representative", desc: "Teams, nominations, trials", icon: "users", href: "/representative",
      children: [
        { label: "Nominations", href: "/nominate" },
        { label: "Nomination status", href: "/nomination-status" },
        { label: "Selected teams", href: "/representative#selected-teams" },
        { label: "Trial info", href: "/representative#trials" },
        { label: "Training", href: "/representative#training" },
        { label: "Tournaments", href: "/tournaments" },
        { label: "Officials", href: "/officials" },
      ],
    },
    { label: "Events", desc: "Calendar", icon: "calendar", href: "/competitions/events" },
    { label: "News", desc: "Latest updates", icon: "news", href: "/news" },
    { label: "Clubs", desc: "Directory", icon: "shield", href: clubsHref },
    {
      label: "Play", desc: "Get involved", icon: "play", href: "/play",
      children: [
        { label: "Play hockey", href: "/play" },
        { label: "Coach or umpire", href: "/officials" },
      ],
    },
    {
      label: "Officials", desc: "Umpires and allocations", icon: "whistle", href: "/officials",
      children: [
        { label: "Officials", href: "/officials" },
        { label: "Umpire allocations", href: "/competitions/officials" },
      ],
    },
    { label: "Search", desc: "Find anything", icon: "search", href: "/search" },
    { label: "Contact", desc: "Get in touch", icon: "phone", href: "/contact" },
  ];
}

/** The item whose own page, or one of whose sub-items, is the current path (for opening it automatically). */
export function activeMenuLabel(items: PortalMenuItem[], pathname: string): string | null {
  const path = (h: string) => h.split("#")[0];
  const hit = items.find((i) => i.children?.some((c) => path(c.href) === pathname) || (i.children && path(i.href) === pathname));
  return hit?.label ?? null;
}
