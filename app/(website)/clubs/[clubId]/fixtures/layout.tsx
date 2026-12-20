import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/seo/pageMeta";

export const metadata: Metadata = pageMeta("Fixtures", "Upcoming fixtures for every team in the club.", "/clubs/[clubId]/fixtures");

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
