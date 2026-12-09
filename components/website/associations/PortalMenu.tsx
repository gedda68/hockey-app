"use client";

// The left-hand Menu on every association page: the usual look, with sections that open to show sub-menu items.

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calendar, ChevronDown, Newspaper, Phone, Play, Search, Shield, Trophy, Users, Gavel } from "lucide-react";
import { activeMenuLabel, type PortalMenuIcon, type PortalMenuItem } from "@/lib/public/portalMenu";

const ICONS: Record<PortalMenuIcon, typeof Trophy> = {
  trophy: Trophy, users: Users, calendar: Calendar, chart: Trophy, shield: Shield, play: Play, whistle: Gavel, news: Newspaper, phone: Phone, search: Search,
};

export default function PortalMenu({ items }: { items: PortalMenuItem[] }) {
  const pathname = usePathname() ?? "/";
  const auto = activeMenuLabel(items, pathname);
  const [open, setOpen] = useState<string | null>(auto);
  const [lastPath, setLastPath] = useState(pathname);
  // Opening the section of the page you moved to, but never overriding a section the person just opened.
  if (lastPath !== pathname) { setLastPath(pathname); setOpen(auto); }

  return (
    <nav aria-label="Menu" className="rounded-2xl border border-white/25 bg-white/10 p-3 shadow-lg backdrop-blur-md">
      <h2 className="mb-2 px-1 text-xs font-black uppercase tracking-[0.2em] text-white/90">Menu</h2>
      <ul className="space-y-1.5">
        {items.map((it) => {
          const Icon = ICONS[it.icon];
          const expandable = Boolean(it.children?.length);
          const isOpen = open === it.label;
          const current = pathname === it.href.split("#")[0];
          const tile = (
            <>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-accent)] text-[var(--brand-on-accent)] shadow-sm ring-1 ring-black/10"><Icon className="h-4 w-4" aria-hidden /></span>
              <span className="min-w-0 flex-1 text-left">
                <span className="block truncate text-[11px] font-black uppercase leading-tight tracking-wide text-white">{it.label}</span>
                {it.desc && <span className="block truncate text-[9px] font-bold leading-snug text-white/70">{it.desc}</span>}
              </span>
            </>
          );
          const row = `flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 transition-colors ${current || isOpen ? "border-[var(--brand-accent)]/60 bg-white/20" : "border-white/20 bg-white/10 hover:bg-white/20"}`;
          return (
            <li key={it.label}>
              {expandable ? (
                <>
                  <button type="button" className={row} aria-expanded={isOpen} aria-controls={`pm-${it.label}`} onClick={() => setOpen(isOpen ? null : it.label)}>
                    {tile}
                    <ChevronDown className={`h-4 w-4 shrink-0 text-white/80 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                  </button>
                  {isOpen && (
                    <ul id={`pm-${it.label}`} className="ml-5 mt-1 space-y-0.5 border-l border-white/25 pl-2">
                      {it.children!.map((c) => {
                        const on = pathname === c.href.split("#")[0] && !c.href.includes("#");
                        return (
                          <li key={c.href + c.label}>
                            <Link href={c.href} aria-current={on ? "page" : undefined} className={`block rounded-lg px-3 py-1.5 text-xs font-bold ${on ? "bg-[var(--brand-accent)] text-[var(--brand-on-accent)]" : "text-white/90 hover:bg-white/15"}`}>{c.label}</Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              ) : (
                <Link href={it.href} aria-current={current ? "page" : undefined} className={row}>{tile}</Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
