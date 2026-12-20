// lib/seo/pageMeta.ts — title, description and canonical address for a public page. The site's title template adds the
// association or club name, and metadataBase turns the path into the address on the visitor's own domain.
import type { Metadata } from "next";

export function pageMeta(title: string, description: string, path: string): Metadata {
  return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path } };
}

/** For pages that should never appear in search: signed-in tools, orders, sign-in steps and personal profiles. */
export const NO_INDEX: Metadata = { robots: { index: false, follow: false } };
