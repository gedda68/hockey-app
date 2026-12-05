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
    <PageSections title={`${club.name} shop`} heading={page.heading} colors={club.colors} mainLabel={page.mainLabel || "Shop"} main={page.html} sections={page.sections}
      after={<>
      <ShopFront scopeType="club" scopeId={club.id} hideHeading />
      <Link href={`/clubs/${encodeURIComponent(club.slug)}/contact`} className="inline-block rounded-xl px-5 py-3 text-sm font-black uppercase tracking-wide text-white" style={{ backgroundColor: club.colors.primary }}>Questions? Contact the club</Link>
      </>}
    />
  );
}
