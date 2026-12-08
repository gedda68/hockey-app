// Any admin link that has no page yet lands here instead of a dead end. Real pages always win over this one.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ComingSoon, { titleFromSlug } from "@/components/ui/ComingSoon";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminComingSoonPage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  if (slug.some((s) => s.includes(".") || s.startsWith("_") || s.startsWith("["))) notFound();
  return (
    <div className="mx-auto max-w-3xl p-6">
      <ComingSoon title={titleFromSlug(slug)} backHref="/admin" backLabel="Back to admin home" />
    </div>
  );
}
