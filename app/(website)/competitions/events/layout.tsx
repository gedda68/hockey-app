import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Events", description: "Upcoming events and the full events calendar." };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
