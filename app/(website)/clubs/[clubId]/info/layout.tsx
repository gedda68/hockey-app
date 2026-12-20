import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/seo/pageMeta";

export const metadata: Metadata = pageMeta("About the club", "About the club, its home ground and where to find its policies.", "/clubs/[clubId]/info");

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
