"use client";

// Bottom of every association page: club logos, then a slim partners-and-sponsors bar that stays at the bottom of the screen.

import { useEffect } from "react";
import Link from "next/link";
import { recordPartnerImpressions, recordPartnerStripClick } from "@/components/website/PartnerStripClickable";
import type { PublicSitePartner } from "@/lib/tenant/tenantPartners";
import type { PortalClub } from "@/lib/public/portalFrame";
import { clubPortalHomeUrl } from "@/lib/tenant/subdomainUrls";

export function PortalClubs({ clubs, directoryHref }: { clubs: PortalClub[]; directoryHref: string }) {
  if (clubs.length === 0) return null;
  return (
    <section aria-label="Member clubs" className="border-t border-white/15 bg-black/25 px-4 py-4 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[96rem] flex-wrap items-center gap-x-4 gap-y-3">
        <Link href={directoryHref} className="text-[10px] font-black uppercase tracking-[0.25em] text-white/80 hover:text-yellow-300">Clubs →</Link>
        <ul className="flex flex-1 flex-wrap items-center gap-2.5">
          {clubs.map((c) => (
            <li key={c.slug}>
              <a href={clubPortalHomeUrl({ shortName: c.shortName, slug: c.slug })} title={c.name} className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-white p-1 ring-1 ring-white/30 transition hover:scale-105 hover:ring-yellow-300">
                {c.logo
                  // eslint-disable-next-line @next/next/no-img-element -- club logo URL
                  ? <img src={c.logo} alt={c.name} className="h-full w-full object-contain" />
                  : <span className="text-xs font-black text-[#06054e]">{(c.shortName || c.name).slice(0, 3).toUpperCase()}</span>}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function PortalPartnerBar({ partners, associationId }: { partners: PublicSitePartner[]; associationId: string }) {
  const count = partners.length;
  useEffect(() => {
    if (count) recordPartnerImpressions("association", associationId, Array.from({ length: count }, (_, i) => i), "portal");
  }, [count, associationId]);
  if (count === 0) return null;
  return (
    <aside aria-label="Partners and sponsors" className="sticky bottom-0 z-20 border-t border-white/20 bg-[#06054e]/95 px-4 py-2 backdrop-blur">
      <div className="mx-auto flex max-w-[96rem] items-center gap-4">
        <span className="hidden shrink-0 text-[10px] font-black uppercase tracking-[0.25em] text-white/70 sm:block">Partners &amp; sponsors</span>
        <ul className="flex flex-1 items-center gap-3 overflow-x-auto py-0.5 [scrollbar-width:none]">
          {partners.map((p, slot) => {
            const inner = p.logoUrl
              // eslint-disable-next-line @next/next/no-img-element -- sponsor logo URL
              ? <img src={p.logoUrl} alt={p.name} className="h-8 w-auto max-w-[8rem] rounded bg-white/95 object-contain px-2 py-1" />
              : <span className="whitespace-nowrap rounded bg-white/15 px-2.5 py-1.5 text-[11px] font-bold uppercase text-white">{p.name}</span>;
            return (
              <li key={p.name} className="shrink-0">
                {p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer sponsored" title={p.name} onClick={() => recordPartnerStripClick("association", associationId, slot, "portal")}>{inner}</a> : inner}
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
