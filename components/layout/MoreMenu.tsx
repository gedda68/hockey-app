"use client";

// The hamburger menu at the top right of the public header: the pages the association has put there (About, governance…),
// grouped under headings. Written in Admin → Website → Pages.

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import type { MorePage } from "@/lib/public/clubSiteMenu";

export function groupMorePages(pages: MorePage[]): { group: string; pages: MorePage[] }[] {
  const out: { group: string; pages: MorePage[] }[] = [];
  for (const p of pages) {
    const g = out.find((x) => x.group === p.group);
    if (g) g.pages.push(p); else out.push({ group: p.group, pages: [p] });
  }
  return out;
}

export default function MoreMenu({ pages }: { pages: MorePage[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  if (pages.length === 0) return null;
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={panelId} aria-label={open ? "Close more pages" : "More pages"}
        className="rounded-lg p-2 text-white hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80">
        {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
      </button>
      {open && (
        <nav id={panelId} aria-label="More pages" className="absolute right-0 top-full z-[1100] mt-2 max-h-[70vh] w-72 overflow-y-auto rounded-2xl bg-white p-3 shadow-2xl ring-1 ring-slate-200">
          {groupMorePages(pages).map((g) => (
            <div key={g.group} className="py-1">
              <p className="px-3 pb-1 text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">{g.group}</p>
              <ul>
                {g.pages.map((p) => (
                  <li key={p.href}><Link href={p.href} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-[var(--brand-ink,#06054e)]">{p.label}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      )}
    </div>
  );
}
