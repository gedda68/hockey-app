// The club's own extra content for a menu page that is otherwise built from live data (News, Fixtures, Events, Join, Contact):
// a banner in the club colours with the club's text and any extra buttons, shown above the standard content.
// Shows nothing until the club has written something.

import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import PageSections from "@/components/clubs/PageSections";
import { resolveSiteClub } from "@/lib/public/clubSite";
import { loadBuiltinPage } from "@/lib/public/clubSiteContent";
import { DEFAULT_MENU_LABELS, type EditableBuiltin } from "@/lib/public/clubSiteMenu";

export default async function ClubPageExtras({ clubKey, pageKey, title }: { clubKey: string; pageKey: EditableBuiltin; title?: string }) {
  const found = await load(clubKey, pageKey);
  if (!found) return null;
  const { club, page } = found;
  const label = DEFAULT_MENU_LABELS[pageKey as keyof typeof DEFAULT_MENU_LABELS] ?? "Page";
  return (
    <div className="mx-auto mb-6 max-w-5xl px-4 pt-6">
      <PageSections title={title ?? `${club.name} ${label.toLowerCase()}`} heading={page.heading} colors={club.colors} mainLabel={page.mainLabel || label} main={page.html} sections={page.sections} />
    </div>
  );
}

async function load(clubKey: string, pageKey: EditableBuiltin) {
  try {
    const db = (await clientPromise).db(dbName());
    const club = await resolveSiteClub(db, clubKey);
    if (!club) return null;
    const page = await loadBuiltinPage(club.id, pageKey);
    return page.html || page.sections.length ? { club, page } : null;
  } catch {
    return null;
  }
}
