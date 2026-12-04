// A page the club has added itself (it has its own menu item). Content is written in Admin → Club website.

import { notFound } from "next/navigation";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { resolveSiteClub } from "@/lib/public/clubSite";
import { loadCustomPage } from "@/lib/public/clubSiteContent";
import PageSections from "@/components/clubs/PageSections";

export const dynamic = "force-dynamic";

export default async function ClubCustomPage({ params }: { params: Promise<{ clubId: string; slug: string }> }) {
  const { clubId, slug } = await params;
  const db = (await clientPromise).db(dbName());
  const club = await resolveSiteClub(db, clubId);
  if (!club) notFound();
  const page = await loadCustomPage(club.id, slug);
  if (!page) notFound();
  return (
    <article className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100 sm:p-8">
      <h1 className="mb-4 text-3xl font-black text-[#06054e]">{page.title}</h1>
      <PageSections mainLabel={page.title} main={page.html} sections={page.sections} />
    </article>
  );
}
