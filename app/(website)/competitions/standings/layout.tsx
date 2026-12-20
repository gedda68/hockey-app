import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/seo/pageMeta";

export const metadata: Metadata = pageMeta("Ladders", "Current ladders for every competition.", "/competitions/standings");

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
