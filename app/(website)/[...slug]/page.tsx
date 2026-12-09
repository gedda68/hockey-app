// Any public link that has no page yet lands here instead of a dead end. Real pages always win over this one.

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import ComingSoon, { titleFromSlug } from "@/components/ui/ComingSoon";
import { loadPublicTenantFromIncomingHost } from "@/lib/tenant/serverTenant";
import { loadCustomPage } from "@/lib/public/clubSiteContent";
import { getPublicAssociationById } from "@/lib/public/publicAssociation";
import PageSections from "@/components/clubs/PageSections";

export const dynamic = "force-dynamic";

/** The association's own published page for a one-segment address, if it has written one. */
async function ownPage(slug: string[]) {
  if (slug.length !== 1) return null;
  const tenant = await loadPublicTenantFromIncomingHost();
  if (tenant?.kind !== "association") return null;
  const [assoc, page] = await Promise.all([getPublicAssociationById(tenant.id), loadCustomPage(tenant.id, slug[0])]);
  return assoc && page ? { assoc, page } : null;
}

// A real page the association wrote is indexed like any other; the "still to be done" placeholder never is.
export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }): Promise<Metadata> {
  const own = await ownPage((await params).slug);
  return own ? { title: own.page.title } : { robots: { index: false, follow: false } };
}

/** Old or shorthand paths that should go to a real page. */
const REDIRECTS: Record<string, string> = {
  "/fixtures": "/competitions/matches",
  "/about/contact": "/contact",
};

export default async function ComingSoonPage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  // Files and odd paths (favicon.ico, .well-known…) are real not-founds, not unbuilt pages.
  if (slug.some((s) => s.includes(".") || s.startsWith("_") || s.startsWith("["))) notFound();
  const to = REDIRECTS[`/${slug.join("/")}`];
  if (to) redirect(to);

  // On an association portal, a page the association has written itself (Admin → Website pages) fills the gap,
  // so things like Terms, Code of conduct or Membership go live as soon as the association adds them.
  const own = await ownPage(slug);
  if (own) {
    const { assoc, page } = own;
    const colors = { primary: assoc.branding?.primaryColor?.trim() || "#06054e", secondary: assoc.branding?.secondaryColor?.trim() || "#090836" };
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 md:px-8">
        <PageSections title={page.title} heading={page.heading} colors={colors} mainLabel={page.mainLabel || page.title} main={page.html} sections={page.sections} />
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <ComingSoon title={titleFromSlug(slug)} backHref="/" backLabel="Back to home" />
    </div>
  );
}
