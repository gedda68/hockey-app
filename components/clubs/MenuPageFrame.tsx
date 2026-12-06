// The standard look of a main page (as Men's, Women's, Info and Shop): a banner in the club colours with the page heading and any
// extra buttons, and the page's content in the card underneath. The club's own text and extra buttons come from the website editor;
// the live content (news, fixtures, events, the join form) is passed as children and shows under the main button.

import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import PageSections from "@/components/clubs/PageSections";
import MainOnly from "@/components/clubs/MainOnly";
import { resolveSiteClub } from "@/lib/public/clubSite";
import { loadBuiltinPage } from "@/lib/public/clubSiteContent";
import { DEFAULT_MENU_LABELS, type EditableBuiltin } from "@/lib/public/clubSiteMenu";

export default async function MenuPageFrame({
  clubKey, pageKey, title, subtitle, colors, children,
}: {
  clubKey?: string; pageKey: EditableBuiltin;
  /** "{club}" is replaced with the club's name. */
  title: string; subtitle?: string; colors?: { primary?: string | null; secondary?: string | null }; children: React.ReactNode;
}) {
  const found = clubKey ? await load(clubKey, pageKey) : null;
  const label = DEFAULT_MENU_LABELS[pageKey as keyof typeof DEFAULT_MENU_LABELS] ?? "Page";
  return (
    <PageSections
      title={title.replace("{club}", found?.club.name ?? "the club")}
      heading={found?.page.heading}
      subtitle={subtitle}
      colors={found?.club.colors ?? { primary: colors?.primary ?? "", secondary: colors?.secondary ?? "" }}
      mainLabel={found?.page.mainLabel || label}
      main={found?.page.html ?? ""}
      sections={found?.page.sections ?? []}
      after={<MainOnly>{children}</MainOnly>}
    />
  );
}

async function load(clubKey: string, pageKey: EditableBuiltin) {
  try {
    const db = (await clientPromise).db(dbName());
    const club = await resolveSiteClub(db, clubKey);
    if (!club) return null;
    return { club, page: await loadBuiltinPage(club.id, pageKey) };
  } catch {
    return null;
  }
}
