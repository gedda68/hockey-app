import type { Metadata } from "next";
import type { ReactNode } from "react";
import { NO_INDEX } from "@/lib/seo/pageMeta";

// Signed-in tools, orders, sign-in steps and personal profiles are not for search engines.
export const metadata: Metadata = NO_INDEX;

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
