import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Competitions", description: "Fixtures, results, ladders and statistics for every competition." };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
