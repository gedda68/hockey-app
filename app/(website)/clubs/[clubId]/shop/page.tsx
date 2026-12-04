// Club shop: goes to the club's own shop when it has set one (club.shopUrl), otherwise a short holding page.

import ShopFront from "@/components/shop/ShopFront";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { resolveSiteClub } from "@/lib/public/clubSite";
import PageSections from "@/components/clubs/PageSections";
import { loadBuiltinPage } from "@/lib/public/clubSiteContent";

export const dynamic = "force-dynamic";

export default async function ClubShopPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const db = (await clientPromise).db(dbName());
  const club = await resolveSiteClub(db, clubId);
  if (!club) notFound();
  const url = typeof club.raw.shopUrl === "string" ? club.raw.shopUrl.trim() : "";
  if (/^https?:\/\//i.test(url)) redirect(url);
  const page = await loadBuiltinPage(club.id, "shop");
  return (
    <section className="space-y-5 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
      <h1 className="text-3xl font-black text-[#06054e]">{club.name} shop</h1>
      {(page.html || page.sections.length > 0) && <PageSections mainLabel="Shop" main={page.html} sections={page.sections} />}
      <ShopFront scopeType="club" scopeId={club.id} hideHeading />
      <Link href={`/clubs/${encodeURIComponent(club.slug)}/contact`} className="inline-block rounded-xl px-5 py-3 text-sm font-black uppercase tracking-wide text-white" style={{ backgroundColor: club.colors.primary }}>Questions? Contact the club</Link>
    </section>
  );
}
