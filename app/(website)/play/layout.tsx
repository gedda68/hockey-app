import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/seo/pageMeta";

export const metadata: Metadata = pageMeta("Play hockey", "Find a club, see how to register and start playing hockey.", "/play");

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
