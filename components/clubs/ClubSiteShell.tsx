// Club pages reached through /clubs/<club> on the main or an association site: the club banner on top and the
// three-column frame below. On a club's own portal the root layout supplies the banner and the (website) layout
// supplies the frame for every page, so the shell adds nothing there.

import ClubBanner, { type ClubShell } from "@/components/clubs/ClubBanner";
import ClubPageFrame from "@/components/clubs/ClubPageFrame";
import type { NavItem } from "@/lib/public/clubSiteMenu";
import type { TickerLine } from "@/components/website/home/HomeResultsTicker";

export default function ClubSiteShell({
  club,
  routeSlug,
  onClubPortal = false,
  home,
  tickerLines,
  nav,
  headerImageUrl,
  children,
}: {
  club: ClubShell;
  /** Canonical segment for /clubs/[routeSlug]/… links */
  routeSlug: string;
  /** On the club's own portal the banner and frame come from the root and (website) layouts. */
  onClubPortal?: boolean;
  /** Association home link for the banner */
  home?: { url: string; label: string };
  tickerLines?: TickerLine[];
  nav?: NavItem[];
  headerImageUrl?: string;
  children: React.ReactNode;
}) {
  if (onClubPortal) return <>{children}</>;
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      <ClubBanner club={club} routeSlug={routeSlug} home={home ?? { url: "/", label: "Main site" }} tickerLines={tickerLines} nav={nav} headerImageUrl={headerImageUrl} />
      <ClubPageFrame club={{ id: club.id, slug: routeSlug }}>{children}</ClubPageFrame>
    </div>
  );
}
