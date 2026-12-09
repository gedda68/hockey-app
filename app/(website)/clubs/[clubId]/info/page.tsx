// Public club information: about the club, home ground, who it plays under, and where to find policies.

import Link from "next/link";
import { notFound } from "next/navigation";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { resolveSiteClub } from "@/lib/public/clubSite";
import PageSections from "@/components/clubs/PageSections";
import { loadBuiltinPage } from "@/lib/public/clubSiteContent";

export const dynamic = "force-dynamic";

export default async function ClubInfoPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const db = (await clientPromise).db(dbName());
  const club = await resolveSiteClub(db, clubId);
  if (!club) notFound();
  const base = `/clubs/${encodeURIComponent(club.slug)}`;
  const page = await loadBuiltinPage(club.id, "info");
  const ground = typeof club.raw.homeGround === "string" ? club.raw.homeGround : "";
  const links = [
    { href: `${base}/register`, label: "Join the club" },
    { href: `${base}/volunteer-duties`, label: "Volunteer duties" },
    { href: `${base}/contact`, label: "Contact and committee" },
    { href: "/privacy", label: "Privacy" },
  ];
  return (
    <div className="space-y-6">
      <PageSections title={`About ${club.name}`} heading={page.heading} subtitle={club.tagline ?? undefined} colors={club.colors} mainLabel={page.mainLabel || "About"} main={page.html} sections={page.sections}
        after={
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          <Fact label="Established" value={club.established ?? ""} />
          <Fact label="Home ground" value={ground} />
          <Fact label="Association" value={club.associationName ?? ""} />
        </dl>
        }>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-600">
          {club.about ?? `${club.name} is a hockey club${club.associationName ? ` in ${club.associationName}` : ""}.`}
        </p>
      </PageSections>
      <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
        <h2 className="mb-3 text-sm font-black uppercase tracking-widest text-[var(--brand-ink,#06054e)]">Good to know</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {links.map((l) => <li key={l.label}><Link href={l.href} className="block rounded-2xl bg-slate-50 p-4 font-black text-[var(--brand-ink,#06054e)] ring-1 ring-slate-100 transition hover:bg-white hover:shadow-md">{l.label}</Link></li>)}
        </ul>
      </section>
    </div>
  );
}

// Static items (no mapped list) so nothing needs a key across the server/client boundary.
function Fact({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-100"><dt className="text-xs font-black uppercase tracking-widest text-slate-400">{label}</dt><dd className="mt-1 font-bold text-slate-800">{value}</dd></div>
  );
}
