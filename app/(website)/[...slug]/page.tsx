// Any public link that has no page yet lands here instead of a dead end. Real pages always win over this one.

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import ComingSoon, { titleFromSlug } from "@/components/ui/ComingSoon";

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
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <ComingSoon title={titleFromSlug(slug)} backHref="/" backLabel="Back to home" />
    </div>
  );
}
