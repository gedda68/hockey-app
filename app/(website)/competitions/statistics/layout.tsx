import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/seo/pageMeta";

export const metadata: Metadata = pageMeta("Statistics", "Goals, cards and other statistics across the competition.", "/competitions/statistics");

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
