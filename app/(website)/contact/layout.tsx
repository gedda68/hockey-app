import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/seo/pageMeta";

export const metadata: Metadata = pageMeta("Contact", "How to get in touch with us.", "/contact");

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
