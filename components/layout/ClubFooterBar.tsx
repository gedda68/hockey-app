"use client";

// A club site's footer: one slim line pinned to the bottom of the screen with the club's partners, Portal login and the copyright.

import ReportProblem from "@/components/ReportProblem";
import { useEffect, useMemo } from "react";
import Link from "next/link";
import { usePublicTenant } from "@/lib/contexts/PublicTenantContext";
import { LogoBadge } from "@/components/brand/LogoBadge";
import type { RelatedAssociation } from "@/lib/public/portalFrame";
import { recordPartnerImpressions, recordPartnerStripClick } from "@/components/website/PartnerStripClickable";

const DEFAULT_PRIMARY = "#06054e";

function isLight(hex: string): boolean {
  const h = hex.replace(/^#/, "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return false;
  const c = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
  return 0.2126 * c(0) + 0.7152 * c(2) + 0.0722 * c(4) > 0.55;
}

export default function ClubFooterBar({ governing = [] }: { governing?: RelatedAssociation[] }) {
  const { tenant } = usePublicTenant();
  const primary = String(tenant?.primaryColor ?? DEFAULT_PRIMARY).trim() || DEFAULT_PRIMARY;
  const accent = String(tenant?.accentColor ?? "#facc15").trim() || "#facc15";
  const light = useMemo(() => isLight(primary), [primary]);
  const partners = tenant?.partners ?? [];
  const count = partners.length;
  const scopeId = tenant?.id ?? "";
  useEffect(() => {
    if (count && scopeId) recordPartnerImpressions("club", scopeId, Array.from({ length: count }, (_, i) => i), "portal");
  }, [count, scopeId]);

  const text = light ? "text-slate-700" : "text-white/75";
  return (
    <footer className={`sticky bottom-0 z-30 border-t backdrop-blur ${light ? "border-slate-300" : "border-white/20"}`} style={{ backgroundColor: `${primary}f2` }}>
      <div className="mx-auto flex max-w-[96rem] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6 sm:py-3.5">
        {governing.length > 0 && (
          <>
            <ul aria-label="Governing bodies" className="flex shrink-0 items-center gap-1.5">
              {governing.map((a, gi) => (
                <li key={`${a.id}-${gi}`}>
                  <a href={a.href} title={a.name} aria-label={a.name} className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full ring-1 ring-white/40 transition hover:scale-105">
                    <LogoBadge urls={a.logos ?? (a.logo ? [a.logo] : [])} name={a.name} initials={(a.code || a.name).slice(0, 3).toUpperCase()} className="h-full w-full" />
                  </a>
                </li>
              ))}
            </ul>
            {count > 0 && <span aria-hidden className="h-6 w-0.5 shrink-0 rounded-full" style={{ backgroundColor: accent }} />}
          </>
        )}
        {count > 0 ? (
          <ul aria-label="Partners and sponsors" className="flex min-w-0 max-w-full flex-1 items-center gap-2 overflow-x-auto [scrollbar-width:none]">
            {partners.map((p, slot) => {
              const inner = p.logoUrl
                // eslint-disable-next-line @next/next/no-img-element -- sponsor logo URL
                ? <img src={p.logoUrl} alt={p.name} className="h-6 w-auto max-w-[6rem] rounded bg-white/95 object-contain px-1.5 py-0.5" />
                : <span className="whitespace-nowrap rounded bg-white/20 px-2 py-1 text-[10px] font-bold uppercase">{p.name}</span>;
              return (
                <li key={`${p.name}-${slot}`} className="shrink-0">
                  {p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer sponsored" title={p.name} onClick={() => recordPartnerStripClick("club", scopeId, slot, "portal")}>{inner}</a> : inner}
                </li>
              );
            })}
          </ul>
        ) : <div className="flex-1" />}
        <div className={`flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold ${text}`}>
          <Link href="/league" className="rounded-full border border-current/40 px-3 py-1 text-[11px] font-bold no-underline opacity-90 transition hover:opacity-100">Fantasy league</Link>
          <Link href="/help" className="rounded-full border border-current/40 px-3 py-1 text-[11px] font-bold no-underline opacity-90 transition hover:opacity-100">Help</Link>
          <ReportProblem label="Report a problem" className="rounded-full border border-current/40 px-3 py-1 text-[11px] font-bold no-underline opacity-90 transition hover:opacity-100" clubId={scopeId || undefined} />
          <Link href="/login" className="rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase" style={{ backgroundColor: accent, color: isLight(accent) ? "#0f172a" : "#ffffff" }}>Portal login</Link>
          <span>© {new Date().getFullYear()} {tenant?.displayName ?? "Brisbane Hockey Association"}</span>
        </div>
      </div>
    </footer>
  );
}
