// Any public link that has no page yet lands here instead of a dead end. Real pages always win over this one.

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import ComingSoon, { titleFromSlug } from "@/components/ui/ComingSoon";
import { loadPublicTenantFromIncomingHost } from "@/lib/tenant/serverTenant";
import { loadCustomPage } from "@/lib/public/clubSiteContent";
import { getPublicAssociationById } from "@/lib/public/publicAssociation";
import PageSections from "@/components/clubs/PageSections";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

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
  if (slug.length === 1) {
    const tenant = await loadPublicTenantFromIncomingHost();
    if (tenant?.kind === "association") {
      const [assoc, page] = await Promise.all([getPublicAssociationById(tenant.id), loadCustomPage(tenant.id, slug[0])]);
      if (assoc && page) {
        const colors = { primary: assoc.branding?.primaryColor?.trim() || "#06054e", secondary: assoc.branding?.secondaryColor?.trim() || "#090836" };
        return (
          <div className="mx-auto max-w-4xl px-4 py-8 md:px-8">
            <PageSections title={page.title} heading={page.heading} colors={colors} mainLabel={page.mainLabel || page.title} main={page.html} sections={page.sections} />
          </div>
        );
      }
    }
  }
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <ComingSoon title={titleFromSlug(slug)} backHref="/" backLabel="Back to home" />
    </div>
  );
}
