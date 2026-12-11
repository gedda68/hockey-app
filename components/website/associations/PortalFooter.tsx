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

const small = "flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-white/30 transition hover:scale-105 hover:ring-[var(--brand-accent)]";
const label = "shrink-0 text-[9px] font-black uppercase tracking-[0.2em] text-white/70";
const LINKS: [string, string][] = [["Competitions", "/competitions"], ["Matches", "/competitions/matches"], ["Clubs", "/clubs"], ["Get involved", "/play"], ["About", "/about"], ["Contact", "/contact"], ["News", "/news"]];

function Group({ title, href, children }: { title: string; href?: string; children: React.ReactNode }) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      {href ? <Link href={href} className={`${label} hover:text-[var(--brand-accent)]`}>{title} →</Link> : <span className={label}>{title}</span>}
      <ul className="flex items-center gap-1.5">{children}</ul>
    </div>
  );
}
const Logo = ({ a }: { a: RelatedAssociation }) => (
  <li><a href={a.href} title={a.name} aria-label={a.name} className={small}><LogoBadge urls={a.logos ?? (a.logo ? [a.logo] : [])} name={a.name} initials={(a.code || a.name).slice(0, 3).toUpperCase()} className="h-full w-full" /></a></li>
);

/**
 * One slim footer that stays at the bottom of the screen: the clubs, governing bodies and member associations as logos,
 * then the site links, the copyright and the partners and sponsors.
 */
export function PortalFooterBar({ clubs, members = [], related, directoryHref, partners, associationId, name }: {
  clubs: PortalClub[]; members?: RelatedAssociation[]; related: RelatedAssociations; directoryHref: string;
  partners: PublicSitePartner[]; associationId: string; name: string;
}) {
  const count = partners.length;
  useEffect(() => {
    if (count) recordPartnerImpressions("association", associationId, Array.from({ length: count }, (_, i) => i), "portal");
  }, [count, associationId]);
  const showClubs = clubs.length > 0;
  const hasLogos = showClubs || members.length > 0 || related.above.length > 0 || related.alongside.length > 0;
  return (
    <footer className="sticky bottom-0 z-30 border-t border-white/20 bg-[var(--brand-frame)]/95 text-white backdrop-blur">
      <div className="mx-auto max-w-[96rem] px-4 sm:px-6">
        {hasLogos && (
          <div className="flex items-center gap-5 overflow-x-auto py-1.5 [scrollbar-width:none]">
            {showClubs && (
              <Group title="Clubs" href={directoryHref}>
                {clubs.map((c) => (
                  <li key={c.slug}>
                    <a href={clubPortalHomeUrl({ shortName: c.shortName, slug: c.slug })} title={c.name} aria-label={c.name} className={small}>
                      <LogoBadge urls={clubLogoUrls([c.shortName, c.slug], c.logo)} name={c.name} initials={(c.shortName || c.name).slice(0, 3).toUpperCase()} className="h-full w-full" />
                    </a>
                  </li>
                ))}
              </Group>
            )}
            {!showClubs && members.length > 0 && <Group title="Member associations">{members.map((m) => <Logo key={m.id} a={m} />)}</Group>}
            {related.above.length > 0 && <Group title="Governing bodies">{related.above.map((a) => <Logo key={a.id} a={a} />)}</Group>}
            {related.alongside.length > 0 && <Group title="Member associations">{related.alongside.map((a) => <Logo key={a.id} a={a} />)}</Group>}
          </div>
        )}
        <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 py-1.5 text-[11px] font-semibold text-white/75 ${hasLogos ? "border-t border-white/10" : ""}`}>
          <nav aria-label="Footer" className="hidden items-center gap-3 sm:flex">
            {LINKS.map(([t, h]) => <Link key={h} href={h} className="hover:text-white hover:underline">{t}</Link>)}
          </nav>
          <Link href="/login" className="rounded-full bg-[var(--brand-accent)] px-2.5 py-0.5 text-[10px] font-black uppercase text-[var(--brand-ink)]">Portal login</Link>
          <span className="text-white/55">© {new Date().getFullYear()} {name}</span>
          {count > 0 && (
            <ul aria-label="Partners and sponsors" className="ml-auto flex min-w-0 max-w-full items-center gap-2 overflow-x-auto [scrollbar-width:none]">
              <li className={`${label} hidden sm:block`}>Partners</li>
              {partners.map((p, slot) => {
                const inner = p.logoUrl
                  // eslint-disable-next-line @next/next/no-img-element -- sponsor logo URL
                  ? <img src={p.logoUrl} alt={p.name} className="h-6 w-auto max-w-[6rem] rounded bg-white/95 object-contain px-1.5 py-0.5" />
                  : <span className="whitespace-nowrap rounded bg-white/15 px-2 py-1 text-[10px] font-bold uppercase text-white">{p.name}</span>;
                return (
                  <li key={p.name} className="shrink-0">
                    {p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer sponsored" title={p.name} onClick={() => recordPartnerStripClick("association", associationId, slot, "portal")}>{inner}</a> : inner}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </footer>
  );
}
