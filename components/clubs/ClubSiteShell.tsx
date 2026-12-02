import ClubBanner, { type ClubShell } from "@/components/clubs/ClubBanner";

export default function ClubSiteShell({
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
  tickerLines?: import("@/components/website/home/HomeResultsTicker").TickerLine[];
  children: React.ReactNode;
}) {

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      {!onClubPortal && <ClubBanner club={club} routeSlug={routeSlug} home={home ?? { url: "/", label: "Main site" }} tickerLines={tickerLines} />}

      <main>{children}</main>
    </div>
  );
}
