"use client";

// A page's main content with small centred buttons beneath it. The first button ("main") shows the page's own
// content; each extra button swaps the middle content for that section (e.g. Home → "History").
// All sections are rendered by the server (already sanitised), so nothing is fetched when switching.

import { useState } from "react";
import ClubRichText from "@/components/clubs/ClubRichText";

export interface SectionView { id: string; label: string; html: string }

export default function PageSections({ mainLabel = "Overview", main, sections, className = "", children }: { mainLabel?: string; main: string; sections: SectionView[]; className?: string; children?: React.ReactNode }) {
  const [active, setActive] = useState("");
  const current = sections.find((s) => s.id === active);
  return (
    <div>
      {sections.length > 0 && (
        <div role="tablist" aria-label="Page sections" className="mb-4 flex flex-wrap justify-center gap-2">
          {[{ id: "", label: mainLabel }, ...sections].map((s) => (
            <button
              key={s.id || "main"} type="button" role="tab" aria-selected={active === s.id}
              onClick={() => setActive(s.id)}
              className={"rounded-full px-4 py-1.5 text-xs font-black uppercase tracking-wide transition " + (active === s.id ? "bg-[#06054e] text-white" : "bg-white text-[#06054e] ring-1 ring-slate-300 hover:bg-slate-50")}
            >{s.label}</button>
          ))}
        </div>
      )}
      {current ? <ClubRichText html={current.html} className={className} /> : main ? <ClubRichText html={main} className={className} /> : children}
    </div>
  );
}
