import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Clubs", description: "Every club, with its teams, fixtures and contact details." };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
