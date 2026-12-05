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
    <PageSections title={page.title} heading={page.heading} colors={club.colors} mainLabel={page.mainLabel || page.title} main={page.html} sections={page.sections} />
  );
}
