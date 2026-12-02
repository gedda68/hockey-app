// Every public club page sits in this shell: the club banner on top, sponsors on the left, the page in the
// middle, next games and latest results on the right (stacked below the page on phones).

import ClubBanner, { type ClubShell } from "@/components/clubs/ClubBanner";
import { ClubLeftSidebar, ClubRightSidebar } from "@/components/clubs/ClubSidebars";
import { loadClubSidebar } from "@/lib/public/clubSidebar";
import type { TickerLine } from "@/components/website/home/HomeResultsTicker";

export default async function ClubSiteShell({
  club,
  routeSlug,
  onClubPortal = false,
  home,
  tickerLines,
  children,
}: {
  club: ClubShell;
  /** Canonical segment for /clubs/[routeSlug]/… links */
  routeSlug: string;
  /** On the club's own portal the banner is rendered once by the root layout, so the shell skips it. */
  onClubPortal?: boolean;
  /** Association home link for the banner */
  home?: { url: string; label: string };
  tickerLines?: TickerLine[];
  children: React.ReactNode;
}) {
  const side = await loadClubSidebar(routeSlug);
  const base = `/clubs/${encodeURIComponent(routeSlug)}`;
  const fixturesHref = `/competitions/matches?clubId=${encodeURIComponent(club.id ?? routeSlug)}`;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      {!onClubPortal && <ClubBanner club={club} routeSlug={routeSlug} home={home ?? { url: "/", label: "Main site" }} tickerLines={tickerLines} />}

      <div className="mx-auto grid max-w-[96rem] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[15rem_minmax(0,1fr)_20rem]">
        <main className="order-1 min-w-0 lg:order-2">{children}</main>
        <aside aria-label="Fixtures and results" className="order-2 lg:order-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto">
          <ClubRightSidebar data={side} fixturesHref={fixturesHref} />
        </aside>
        <aside aria-label="Sponsors" className="order-3 lg:order-1 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto">
          <ClubLeftSidebar data={side} base={base} />
        </aside>
      </div>
    </div>
  );
}
