// A page the association has added itself (it has its own menu item). Written in Admin → Association → Website.

import { notFound } from "next/navigation";
import { loadCustomPage } from "@/lib/public/clubSiteContent";
import { getPublicAssociationById } from "@/lib/public/publicAssociation";
import PageSections from "@/components/clubs/PageSections";

export const dynamic = "force-dynamic";

export default async function AssociationCustomPage({ params }: { params: Promise<{ associationId: string; slug: string }> }) {
  const { associationId, slug } = await params;
  const assoc = await getPublicAssociationById(associationId);
  if (!assoc) notFound();
  const page = await loadCustomPage(associationId, slug);
  if (!page) notFound();
  const colors = { primary: assoc.branding?.primaryColor?.trim() || "#06054e", secondary: assoc.branding?.secondaryColor?.trim() || "#090836" };
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 md:px-8">
      <PageSections title={page.title} heading={page.heading} colors={colors} mainLabel={page.mainLabel || page.title} main={page.html} sections={page.sections} />
    </main>
  );
}
