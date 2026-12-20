import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Tournament", description: "Draw, results and ladders for the tournament." };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
