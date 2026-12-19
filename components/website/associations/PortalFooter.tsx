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
/** Icons only: the group's name is for screen readers, and a coloured pipe separates one group from the next. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <ul aria-label={title} className="flex shrink-0 items-center gap-1.5">{children}</ul>;
}
export const Pipe = () => <span aria-hidden className="h-6 w-0.5 shrink-0 rounded-full bg-[var(--brand-accent)]" />;
const Logo = ({ a }: { a: RelatedAssociation }) => (
  <li><a href={a.href} title={a.name} aria-label={a.name} className={small}><LogoBadge urls={a.logos ?? (a.logo ? [a.logo] : [])} name={a.name} initials={(a.code || a.name).slice(0, 3).toUpperCase()} className="h-full w-full" /></a></li>
);

/**
 * One slim footer that stays at the bottom of the screen: the clubs, governing bodies and member associations as logos,
 * with the partners and sponsors, Portal login and the copyright on the same line.
 */
export function PortalFooterBar({ clubs, members = [], related, partners, associationId, name }: {
  clubs: PortalClub[]; members?: RelatedAssociation[]; related: RelatedAssociations; directoryHref?: string;
  partners: PublicSitePartner[]; associationId: string; name: string;
}) {
  const count = partners.length;
  useEffect(() => {
    if (count) recordPartnerImpressions("association", associationId, Array.from({ length: count }, (_, i) => i), "portal");
  }, [count, associationId]);
  const showClubs = clubs.length > 0;
  const clubsNode = (
    <Group title="Clubs">
      {clubs.map((c, i) => (
        <li key={`${c.slug}-${i}`}>
          <a href={clubPortalHomeUrl({ shortName: c.shortName, slug: c.slug })} title={c.name} aria-label={c.name} className={small}>
            <LogoBadge urls={clubLogoUrls([c.shortName, c.slug], c.logo)} name={c.name} initials={(c.shortName || c.name).slice(0, 3).toUpperCase()} className="h-full w-full" />
          </a>
        </li>
      ))}
    </Group>
  );
  const groups = [
    ...(showClubs ? [{ title: "Clubs", node: clubsNode }] : []),
    ...(!showClubs && members.length > 0 ? [{ title: "Member associations", node: <Group title="Member associations">{members.map((m, i) => <Logo key={`${m.id}-${i}`} a={m} />)}</Group> }] : []),
    ...(related.above.length > 0 ? [{ title: "Governing bodies", node: <Group title="Governing bodies">{related.above.map((a, i) => <Logo key={`${a.id}-${i}`} a={a} />)}</Group> }] : []),
    ...(related.alongside.length > 0 ? [{ title: "Member associations ", node: <Group title="Member associations">{related.alongside.map((a, i) => <Logo key={`${a.id}-${i}`} a={a} />)}</Group> }] : []),
  ];
  return (
    <footer className="sticky bottom-0 z-30 border-t border-white/20 bg-[var(--brand-frame)]/95 text-white backdrop-blur">
      <div className="mx-auto flex max-w-[96rem] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6 sm:py-3.5">
        <div className="flex min-w-0 max-w-full flex-1 items-center gap-3 overflow-x-auto [scrollbar-width:none]">
          {groups.map((g, i) => (
            <div key={`${g.title}-${i}`} className="flex shrink-0 items-center gap-3">
              {i > 0 && <Pipe />}
              {g.node}
            </div>
          ))}
        </div>
        {count > 0 && groups.length > 0 && <Pipe />}
        {count > 0 && (
          <ul aria-label="Partners and sponsors" className="flex min-w-0 max-w-full items-center gap-2 overflow-x-auto [scrollbar-width:none]">
            {partners.map((p, slot) => {
              const inner = p.logoUrl
                // eslint-disable-next-line @next/next/no-img-element -- sponsor logo URL
                ? <img src={p.logoUrl} alt={p.name} className="h-6 w-auto max-w-[6rem] rounded bg-white/95 object-contain px-1.5 py-0.5" />
                : <span className="whitespace-nowrap rounded bg-white/15 px-2 py-1 text-[10px] font-bold uppercase text-white">{p.name}</span>;
              return (
                <li key={`${p.name}-${slot}`} className="shrink-0">
                  {p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer sponsored" title={p.name} onClick={() => recordPartnerStripClick("association", associationId, slot, "portal")}>{inner}</a> : inner}
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-white/70">
          <Link href="/league" className="rounded-full border border-white/40 px-3 py-1 text-[11px] font-bold text-white no-underline hover:bg-white/15">Fantasy league</Link>
          <Link href="/login" className="rounded-full bg-[var(--brand-accent)] px-2.5 py-0.5 text-[10px] font-black uppercase text-[var(--brand-ink)]">Portal login</Link>
          <span>© {new Date().getFullYear()} {name}</span>
        </div>
      </div>
    </footer>
  );
}
