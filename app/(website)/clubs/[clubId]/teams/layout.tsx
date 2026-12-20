import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Teams", description: "The club's teams for the season." };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
