"use client";

// Bottom of every association page: club logos, then a slim partners-and-sponsors bar that stays at the bottom of the screen.

import { useEffect } from "react";
import { LogoBadge } from "@/components/brand/LogoBadge";
import { clubLogoUrls } from "@/lib/brand/logoCandidates";
import Link from "next/link";
import { recordPartnerImpressions, recordPartnerStripClick } from "@/components/website/PartnerStripClickable";
import type { PublicSitePartner } from "@/lib/tenant/tenantPartners";
import type { PortalClub, RelatedAssociations, RelatedAssociation } from "@/lib/public/portalFrame";
import { clubPortalHomeUrl } from "@/lib/tenant/subdomainUrls";

const badge = "flex h-11 w-11 items-center justify-center overflow-hidden rounded-full ring-1 ring-white/30 transition hover:scale-105 hover:ring-[var(--brand-accent)]";

/**
 * The row of logos above the partners bar: the association's clubs, or, when it has none, the associations that
 * report to it (Hockey Queensland shows Brisbane, Gold Coast and Rockhampton).
 */
export function PortalClubs({ clubs, members = [], directoryHref }: { clubs: PortalClub[]; members?: RelatedAssociation[]; directoryHref: string }) {
  const showClubs = clubs.length > 0;
  if (!showClubs && members.length === 0) return null;
  return (
    <section aria-label={showClubs ? "Member clubs" : "Member associations"} className="border-t border-white/15 bg-black/25 px-4 py-4 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[96rem] flex-wrap items-center gap-x-4 gap-y-3">
        {showClubs
          ? <Link href={directoryHref} className="text-[10px] font-black uppercase tracking-[0.25em] text-white/80 hover:text-[var(--brand-accent)]">Clubs →</Link>
          : <span className="text-[10px] font-black uppercase tracking-[0.25em] text-white/80">Member Associations →</span>}
        <ul className="flex flex-1 flex-wrap items-center gap-2.5">
          {showClubs
            ? clubs.map((c) => (
                <li key={c.slug}>
                  <a href={clubPortalHomeUrl({ shortName: c.shortName, slug: c.slug })} title={c.name} aria-label={c.name} className={badge}>
                    <LogoBadge urls={clubLogoUrls([c.shortName, c.slug], c.logo)} name={c.name} initials={(c.shortName || c.name).slice(0, 3).toUpperCase()} className="h-full w-full" />
                  </a>
                </li>
              ))
            : members.map((m) => (
                <li key={m.id}>
                  <a href={m.href} title={m.name} aria-label={m.name} className={badge}>
                    <LogoBadge urls={m.logos ?? (m.logo ? [m.logo] : [])} name={m.name} initials={(m.code || m.name).slice(0, 3).toUpperCase()} className="h-full w-full" />
                  </a>
                </li>
              ))}
        </ul>
      </div>
    </section>
  );
}

/** Logo only (the name shows on hover and for screen readers) so any number of associations fits. */
function AssocLink({ a }: { a: RelatedAssociation }) {
  return (
    <li>
      <a href={a.href} title={a.name} aria-label={a.name} className={badge}>
        <LogoBadge urls={a.logos ?? (a.logo ? [a.logo] : [])} name={a.name} initials={(a.code || a.name).slice(0, 3).toUpperCase()} className="h-full w-full" />
      </a>
    </li>
  );
}

/** Associations above this one, and those sharing its parent. Each opens that association's own site. */
export function PortalRelated({ related }: { related: RelatedAssociations }) {
  if (related.above.length === 0 && related.alongside.length === 0) return null;
  return (
    <section aria-label="Related associations" className="border-t border-white/15 bg-black/20 px-4 py-4">
      <div className="mx-auto grid max-w-[96rem] gap-4 md:grid-cols-2">
        {related.above.length > 0 && (
          <div>
            <h2 className="mb-2 text-[10px] font-black uppercase tracking-[0.25em] text-white/70">Governing bodies</h2>
            <ul className="flex flex-wrap gap-2">{related.above.map((a) => <AssocLink key={a.id} a={a} />)}</ul>
          </div>
        )}
        {related.alongside.length > 0 && (
          <div>
            <h2 className="mb-2 text-[10px] font-black uppercase tracking-[0.25em] text-white/70">Member Associations</h2>
            <ul className="flex flex-wrap gap-2">{related.alongside.map((a) => <AssocLink key={a.id} a={a} />)}</ul>
          </div>
        )}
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
    <aside aria-label="Partners and sponsors" className="sticky bottom-0 z-20 border-t border-white/20 bg-[var(--brand-frame)]/95 px-4 py-2 backdrop-blur">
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
