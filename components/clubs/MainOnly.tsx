"use client";

// Shows its children only while the page's main button is showing (not while one of the extra buttons is open).
import { useContext } from "react";
import { ActivePageContext } from "@/components/clubs/activePage";

export default function MainOnly({ children }: { children: React.ReactNode }) {
  const active = useContext(ActivePageContext);
  return active === null || active === "main" ? <>{children}</> : null;
}
