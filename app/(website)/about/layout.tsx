import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/seo/pageMeta";

export const metadata: Metadata = pageMeta("About", "Who we are, what we do and how to get involved in hockey.", "/about");

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
