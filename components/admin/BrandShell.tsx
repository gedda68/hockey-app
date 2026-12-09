// components/admin/BrandShell.tsx
// Client wrapper that reads BrandContext and writes CSS custom properties
// onto the root admin div, so any component can use var(--brand-primary) etc.

"use client";

import { ReactNode } from "react";
import { useBrand } from "@/lib/contexts/BrandContext";
import { portalPalette } from "@/lib/brand/portalPalette";

export default function BrandShell({ children }: { children: ReactNode }) {
  const { brand } = useBrand();

  const primary   = brand?.primaryColor   ?? "#06054e";
  const secondary = brand?.secondaryColor ?? "#1a1870";
  const tertiary  = brand?.tertiaryColor ?? secondary;
  const accent    = brand?.accentColor    ?? "#FFD700";

  return (
    <div
      className="min-h-screen bg-slate-50"
      style={
        {
          // Also gives every component the frame / ink / readable-text colours derived from the brand.
          ...portalPalette({ primaryColor: primary, secondaryColor: secondary, tertiaryColor: tertiary, accentColor: accent }),
        } as React.CSSProperties
      }
    >
      {children}
    </div>
  );
}
