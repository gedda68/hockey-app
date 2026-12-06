"use client";

// A page's banner and content. The banner is in the club's colours: the heading, then small centred buttons.
// The first button shows the page's own content; each extra button swaps the content and (optionally) the heading
// (e.g. About → "CHC History"). Everything is rendered by the server (already sanitised), so switching fetches nothing.

import { useState } from "react";
import ClubRichText from "@/components/clubs/ClubRichText";
import { ActivePageContext } from "@/components/clubs/activePage";

export interface SectionView { id: string; label: string; heading?: string; html: string }

export default function PageSections({
  title, heading, subtitle, kicker, colors, mainLabel = "Overview", main, sections, className = "", children, after, defaultSection = "",
}: {
  title: string; heading?: string; subtitle?: string; kicker?: string;
  colors?: { primary: string; secondary: string };
  mainLabel?: string; main: string; sections: SectionView[]; className?: string;
  /** Shown as the main content when the page has none of its own. */
  children?: React.ReactNode;
  /** Always shown under the content (facts, shop, action buttons). */
  after?: React.ReactNode;
  /** Id of the button chosen when the page opens ("" = the main content). */
  defaultSection?: string;
}) {
  const [active, setActive] = useState(defaultSection);
  const current = sections.find((s) => s.id === active);
  const primary = colors?.primary || "#06054e";
  const secondary = colors?.secondary || "#090836";
  // A button with no heading of its own shows its button name in the banner, never the main page heading.
  const shown = current ? current.heading || current.label : heading || title;
  return (
    <section className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-100">
      <header className="px-6 pb-5 pt-6 text-white" style={{ background: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)` }}>
        {kicker && !current && <p className="text-xs font-black uppercase tracking-widest text-white/70">{kicker}</p>}
        <h1 className="text-3xl font-black">{shown}</h1>
        {subtitle && !current && <p className="mt-1 text-sm font-semibold text-white/80">{subtitle}</p>}
        {sections.length > 0 && (
          <div role="tablist" aria-label="Page sections" className="mt-4 flex flex-wrap justify-center gap-2">
            {[{ id: "", label: mainLabel }, ...sections].map((s) => (
              <button
                key={s.id || "main"} type="button" role="tab" aria-selected={active === s.id}
                onClick={() => setActive(s.id)}
                className={"rounded-full px-4 py-1.5 text-xs font-black uppercase tracking-wide transition " + (active === s.id ? "bg-white text-slate-900 shadow" : "bg-white/15 text-white ring-1 ring-white/40 hover:bg-white/25")}
              >{s.label}</button>
            ))}
          </div>
        )}
      </header>
      <div className="space-y-4 p-6">
        {current ? <ClubRichText html={current.html} className={className} /> : main ? <ClubRichText html={main} className={className} /> : children}
        <ActivePageContext.Provider value={active || "main"}>{after}</ActivePageContext.Provider>
      </div>
    </section>
  );
}
