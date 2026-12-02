// The three-column frame every public club page sits in: sponsors (with open nominations) on the left, the page in
// the middle, next games and latest results on the right (stacked under the page on phones).

import { ClubLeftSidebar, ClubRightSidebar } from "@/components/clubs/ClubSidebars";
import { loadClubSidebar } from "@/lib/public/clubSidebar";

export default async function ClubPageFrame({
  club,
  children,
}: {
  club: { id?: string; slug: string };
  children: React.ReactNode;
}) {
  const side = await loadClubSidebar(club.slug);
  const base = `/clubs/${encodeURIComponent(club.slug)}`;
  const fixturesHref = `/competitions/matches?clubId=${encodeURIComponent(club.id ?? club.slug)}`;

  return (
    <div className="bg-gradient-to-br from-slate-50 to-slate-100">
      <div className="mx-auto grid max-w-[96rem] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[15rem_minmax(0,1fr)_20rem]">
        <div className="order-1 min-w-0 overflow-hidden rounded-3xl lg:order-2">{children}</div>
        <aside aria-label="Fixtures and results" className="order-2 lg:order-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto">
          <ClubRightSidebar data={side} fixturesHref={fixturesHref} clubKey={club.slug} />
        </aside>
        <aside aria-label="Sponsors and nominations" className="order-3 lg:order-1 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto">
          <ClubLeftSidebar data={side} base={base} />
        </aside>
      </div>
    </div>
  );
}
