"use client";

// Bottom of every association page: club logos, then a slim partners-and-sponsors bar that stays at the bottom of the screen.

import { useEffect, useState } from "react";
import Link from "next/link";
import { recordPartnerImpressions, recordPartnerStripClick } from "@/components/website/PartnerStripClickable";
import type { PublicSitePartner } from "@/lib/tenant/tenantPartners";
import type { PortalClub, RelatedAssociations, RelatedAssociation } from "@/lib/public/portalFrame";
import { clubPortalHomeUrl } from "@/lib/tenant/subdomainUrls";

/** True when most visible pixels are light, so the logo would disappear on a white badge. */
function isLightLogo(img: HTMLImageElement): boolean {
  try {
    const c = document.createElement("canvas"); c.width = c.height = 24;
    const ctx = c.getContext("2d"); if (!ctx) return false;
    ctx.drawImage(img, 0, 0, 24, 24);
    const d = ctx.getImageData(0, 0, 24, 24).data;
    let n = 0, sum = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40) { n++; sum += (d[i] + d[i + 1] + d[i + 2]) / 3; }
    return n > 20 && sum / n > 200;
  } catch { return false; } // cross-origin image: can't inspect, keep the white badge
}

/** A round badge with a logo (tries each format in turn); light logos get a dark backing; initials when none load. */
function Badge({ logo, logos, name, initials, size = "full" }: { logo?: string; logos?: string[]; name: string; initials: string; size?: "full" | "sm" }) {
  const list = logos?.length ? logos : logo ? [logo] : [];
  const [i, setI] = useState(0);
  const [light, setLight] = useState(false);
  const shown = i < list.length;
  const wrap = size === "sm" ? "h-5 w-5" : "h-full w-full";
  return (
    <span className={`flex ${wrap} items-center justify-center overflow-hidden rounded-full ${light ? "bg-[var(--brand-frame,#06054e)]" : "bg-white"} ${size === "sm" ? "" : "p-0"}`}>
      {shown
        // eslint-disable-next-line @next/next/no-img-element -- logo URL
        ? <img src={list[i]} alt={name} onError={() => setI(i + 1)} onLoad={(e) => setLight(isLightLogo(e.currentTarget))} className="h-full w-full object-contain p-0.5" />
        : <span className={`${size === "sm" ? "text-[7px]" : "text-xs"} font-black text-[var(--brand-ink,#06054e)]`}>{initials}</span>}
    </span>
  );
}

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
          : <span className="text-[10px] font-black uppercase tracking-[0.25em] text-white/80">Associations →</span>}
        <ul className="flex flex-1 flex-wrap items-center gap-2.5">
          {showClubs
            ? clubs.map((c) => (
                <li key={c.slug}>
                  <a href={clubPortalHomeUrl({ shortName: c.shortName, slug: c.slug })} title={c.name} className={badge}>
                    <Badge logo={c.logo} name={c.name} initials={(c.shortName || c.name).slice(0, 3).toUpperCase()} />
                  </a>
                </li>
              ))
            : members.map((m) => (
                <li key={m.id}>
                  <a href={m.href} title={m.name} className={badge}>
                    <Badge logo={m.logo} logos={m.logos} name={m.name} initials={(m.code || m.name).slice(0, 3).toUpperCase()} />
                  </a>
                </li>
              ))}
        </ul>
      </div>
    </section>
  );
}

function AssocLink({ a }: { a: RelatedAssociation }) {
  return (
    <li>
      <a href={a.href} className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20">
        <Badge logo={a.logo} logos={a.logos} name={a.name} initials={(a.code || a.name).slice(0, 3).toUpperCase()} size="sm" />
        {a.name}
        <span aria-hidden className="text-white/60">↗</span>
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
            <h2 className="mb-2 text-[10px] font-black uppercase tracking-[0.25em] text-white/70">Associations alongside us</h2>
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
