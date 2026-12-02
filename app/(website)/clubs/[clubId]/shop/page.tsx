// Club shop: goes to the club's own shop when it has set one (club.shopUrl), otherwise a short holding page.

import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { resolveSiteClub } from "@/lib/public/clubSite";
import { loadBuiltinPageHtml } from "@/lib/public/clubSiteContent";
import ClubRichText from "@/components/clubs/ClubRichText";

export const dynamic = "force-dynamic";

export default async function ClubShopPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const db = (await clientPromise).db(dbName());
  const club = await resolveSiteClub(db, clubId);
  if (!club) notFound();
  const url = typeof club.raw.shopUrl === "string" ? club.raw.shopUrl.trim() : "";
  if (/^https?:\/\//i.test(url)) redirect(url);
  const custom = await loadBuiltinPageHtml(club.id, "shop");
  return (
    <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
      <h1 className="text-3xl font-black text-[#06054e]">{club.name} shop</h1>
      {custom ? <ClubRichText html={custom} className="mt-3" /> : <p className="mt-2 text-sm text-slate-600">The club shop isn’t online yet. For playing kit and club merchandise, please get in touch.</p>}
      <Link href={`/clubs/${encodeURIComponent(club.slug)}/contact`} className="mt-4 inline-block rounded-xl px-5 py-3 text-sm font-black uppercase tracking-wide text-white" style={{ backgroundColor: club.colors.primary }}>Contact the club</Link>
    </section>
  );
}
