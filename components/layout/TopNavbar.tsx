// components/layout/TopNavbar.tsx
"use client";

import { useState, useEffect, useRef, useId, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Calendar,
  Shield,
  Users,
  Menu,
  X,
  ChevronDown,
  Phone,
  Play,
  LogIn,
} from "lucide-react";
import { DEFAULT_SITE_NAME } from "@/lib/brand/siteNames";
import { LogoBadge } from "@/components/brand/LogoBadge";
import { associationLogoUrls, clubLogoUrls } from "@/lib/brand/logoCandidates";
import type { PublicTenantPayload } from "@/lib/tenant/portalHost";
import type { PublicSitePartner } from "@/lib/tenant/tenantPartners";
import { PUBLIC_NAV } from "@/lib/public/publicNav";
import { usePublicTenant } from "@/lib/contexts/PublicTenantContext";
import { LinkButton } from "@/components/ui/LinkButton";
import { portalPalette, textOnBlend } from "@/lib/brand/portalPalette";
import ClubsDrawer from "@/components/ui/ClubsDrawer";
import ThemeToggle from "@/components/theme/ThemeToggle";
import { useFocusTrap } from "@/lib/a11y/useFocusTrap";
import MoreMenu, { groupMorePages } from "@/components/layout/MoreMenu";
import type { MorePage } from "@/lib/public/clubSiteMenu";
import HeaderSearch from "@/components/website/HeaderSearch";
import HomeResultsTicker, {
  type TickerLine,
} from "@/components/website/home/HomeResultsTicker";

const NAV_ICONS = { calendar: Calendar, play: Play, users: Users, phone: Phone } as const;
const navItems = PUBLIC_NAV.map((n) => ({ ...n, icon: NAV_ICONS[n.icon] }));

interface TopNavbarProps {
  clubs: Array<{
    name: string;
    slug: string;
    portalHomeUrl: string;
    icon?: string;
    iconSrc?: string;
    logo?: string;
    shortName?: string;
    colors?: {
      primary?: string;
    };
  }>;
  tickerLines?: TickerLine[];
  /** The tenant the server resolved for this request: used until the page has hydrated so both renders agree. */
  serverTenant?: PublicTenantPayload | null;
  /** Pages the association put under the hamburger menu at the top right. */
  morePages?: MorePage[];
}

/** Small external sponsor links either side of the association name. */
function SponsorRail({ partners, align }: { partners: PublicSitePartner[]; align: "start" | "end" }) {
  if (partners.length === 0) return <div />;
  return (
    <ul aria-label="Sponsors" className={`hidden min-w-0 items-center gap-2 lg:flex ${align === "end" ? "justify-end" : "justify-start"}`}>
      {partners.map((p) => {
        const inner = p.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- sponsor logo URL
          <img src={p.logoUrl} alt={p.name} className="h-7 w-auto max-w-[5.5rem] rounded bg-white/90 object-contain px-1.5 py-0.5" />
        ) : (
          <span className="rounded bg-white/15 px-2 py-1 text-[10px] font-bold uppercase text-white">{p.name}</span>
        );
        return (
          <li key={p.name} className="shrink-0">
            {p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer sponsored" title={p.name}>{inner}</a> : inner}
          </li>
        );
      })}
    </ul>
  );
}

/** The current association/club logo, shown at the left of the header; falls back to files in public/icons, then initials. */
function TenantMark({ tenant, className }: { tenant: PublicTenantPayload | null | undefined; className: string }) {
  if (!tenant) return <LogoBadge urls={["/icons/BHA-bg.png"]} name={DEFAULT_SITE_NAME} initials="BHA" className={className} />;
  const urls = tenant.kind === "association"
    ? associationLogoUrls(tenant.id, tenant.logo)
    : clubLogoUrls([tenant.shortName, tenant.portalSlug, tenant.pathSlug, tenant.id], tenant.logo);
  return (
    <LogoBadge key={tenant.id} urls={urls} name={tenant.displayName} initials={(tenant.shortName || tenant.displayName).slice(0, 3).toUpperCase()}
      className={`${className} ring-2 ring-white/40 shadow`} textClass="text-sm" />
  );
}

export default function TopNavbar({ clubs, tickerLines = [], serverTenant = null, morePages = [] }: TopNavbarProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [openSubMenu, setOpenSubMenu] = useState<string | null>(null);
  const [openDesktopMenu, setOpenDesktopMenu] = useState<string | null>(null);
  const [clubsDrawerOpen, setClubsDrawerOpen] = useState(false);
  const pathname = usePathname();
  const { tenant: contextTenant } = usePublicTenant();
  // First render (server and hydration) uses the server's own answer; afterwards the live context, which may refresh.
  const hydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const portalTenant = hydrated ? contextTenant : serverTenant;
  const publicHeaderBannerUrl = portalTenant?.publicHeaderBannerUrl?.trim();
  const usePublicHeaderBanner = Boolean(portalTenant && publicHeaderBannerUrl);
  const isAssoc = portalTenant?.kind === "association";
  const sponsors = (portalTenant?.partners ?? []).slice(0, 6);
  // The BHA's public name is "Hockey Brisbane"; other associations show their own name.
  const headerTitle = portalTenant?.headerTitle || portalTenant?.displayName || "";
  const sponsorsLeft = sponsors.filter((_, i) => i % 2 === 0);
  const sponsorsRight = sponsors.filter((_, i) => i % 2 === 1);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const mobileDrawerRef = useRef<HTMLElement>(null);
  const mobileNavTitleId = useId();

  useFocusTrap(mobileDrawerRef, isOpen, () => setIsOpen(false));

  // Lock vertical scroll when mobile menu or clubs drawer is open
  useEffect(() => {
    document.body.style.overflowY =
      isOpen || clubsDrawerOpen ? "hidden" : "auto";
    return () => {
      document.body.style.overflowY = "auto";
    };
  }, [isOpen, clubsDrawerOpen]);

  // Close all menus on route change
  useEffect(() => {
    setIsOpen(false);
    setOpenSubMenu(null);
    setOpenDesktopMenu(null);
    setClubsDrawerOpen(false);
  }, [pathname]);

  // Close desktop dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setOpenDesktopMenu(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const toggleDesktopMenu = (name: string) => {
    setOpenDesktopMenu(openDesktopMenu === name ? null : name);
  };

  return (
    <>
      {/* NAVBAR — compact single row so fixed header + pt-20 does not overlap content */}
      <div className="w-full shadow-md">
        <nav
          className={
            portalTenant && usePublicHeaderBanner
              ? "relative w-full h-[var(--public-header-height)] flex flex-col overflow-visible transition-all duration-300 ease-out"
              : portalTenant
                ? "w-full h-[var(--public-header-height)] flex flex-col transition-all duration-300 ease-out"
                : "w-full h-[var(--public-header-height)] flex flex-col bg-gradient-to-r from-green-500 via-yellow-400 to-[var(--brand-frame,#06054e)] transition-all duration-300 ease-out"
          }
          style={{
            // The dropdown group captions pick up the club's accent colour
            ...(portalTenant ? ({ "--club-accent": portalTenant.accentColor, ...portalPalette(portalTenant) } as React.CSSProperties) : {}),
            ...(portalTenant && !usePublicHeaderBanner
              ? { background: `linear-gradient(90deg, ${portalTenant.primaryColor} 0%, ${portalTenant.accentColor} 42%, ${portalTenant.secondaryColor} 100%)` }
              : {}),
          }}
        >
          {usePublicHeaderBanner ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- tenant branding URL */}
              <img
                src={publicHeaderBannerUrl}
                alt=""
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              />
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/50 via-black/35 to-black/50"
                aria-hidden
              />
            </>
          ) : null}
          {isAssoc ? (
          <div className="relative grid min-h-[52px] w-full max-w-[1600px] flex-1 mx-auto grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 sm:gap-4 sm:px-4">
            <SponsorRail partners={sponsorsLeft} align="end" />
            <div className="flex min-w-0 items-center justify-center gap-3 sm:gap-5">
            <Link
              href="/"
              aria-label={`${headerTitle} home`}
              className="flex min-w-0 items-center gap-3 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:gap-4"
            >
              <TenantMark tenant={portalTenant} className="h-12 w-12 sm:h-14 sm:w-14 md:h-[4.5rem] md:w-[4.5rem]" />
              <span style={portalTenant && !usePublicHeaderBanner ? { color: textOnBlend([portalTenant.primaryColor, portalTenant.accentColor, portalTenant.secondaryColor]) } : undefined} className="truncate text-xl font-black uppercase leading-tight tracking-wide text-white drop-shadow sm:text-3xl md:text-4xl lg:text-5xl">
                {headerTitle}
              </span>
            </Link>
            <div className="flex shrink-0 items-center gap-1" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setIsOpen((v) => !v)}
                className="rounded-lg p-2 hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 md:hidden"
                aria-expanded={isOpen}
                aria-controls="public-mobile-nav"
                aria-label={isOpen ? "Close menu" : "Open menu"}
              >
                {isOpen ? <X className="h-7 w-7 text-white" /> : <Menu className="h-7 w-7 text-white" />}
              </button>
              <div className="hidden shrink-0 items-center gap-1 md:flex">
                <ThemeToggle className="ml-1" />
                <LinkButton href="/login" bgColor={portalTenant ? "bg-[var(--brand-accent)]" : "bg-yellow-400"} textColor={portalTenant ? "text-[var(--brand-on-accent)]" : "text-[var(--brand-ink,#06054e)]"} hoverBgColor="hover:brightness-110" hoverTextColor="hover:text-[var(--brand-on-accent)]">
                  <LogIn className="h-4 w-4" />
                  Login
                </LinkButton>
                {isAssoc && <MoreMenu pages={morePages} />}
              </div>
            </div>
            </div>
            <SponsorRail partners={sponsorsRight} align="start" />
          </div>
          ) : (
          <div className="relative flex-1 min-h-0 w-full max-w-[1600px] mx-auto pl-1.5 pr-3 sm:pl-2 sm:pr-4 flex items-center justify-between gap-2 sm:gap-3 min-h-[52px]">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 md:flex-initial">
              <Link
                href="/"
                aria-label="Home"
                className="flex shrink-0 items-center self-stretch py-0.5 -ml-0.5 sm:-ml-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-lg"
              >
                <TenantMark tenant={portalTenant} className="h-12 w-12 sm:h-14 sm:w-14 md:h-[3.75rem] md:w-[3.75rem]" />
              </Link>
              <span className="hidden sm:inline font-extrabold text-white text-[10px] sm:text-xs md:text-sm uppercase tracking-wide leading-tight min-w-0 flex-1 md:max-w-[14rem] lg:max-w-[20rem] truncate">
                {portalTenant?.displayName ?? DEFAULT_SITE_NAME}
              </span>
            </div>

            <div
              className="flex flex-1 min-w-0 justify-end items-center gap-1 sm:gap-2"
              ref={dropdownRef}
            >
              {/* Mobile Hamburger */}
              <button
                type="button"
                onClick={() => setIsOpen((v) => !v)}
                className="p-2 rounded-lg hover:bg-white/20 md:hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                aria-expanded={isOpen}
                aria-controls="public-mobile-nav"
                aria-label={isOpen ? "Close menu" : "Open menu"}
              >
                {isOpen ? (
                  <X className="h-7 w-7 text-white" />
                ) : (
                  <Menu className="h-7 w-7 text-white" />
                )}
              </button>

              {/* Desktop Links */}
              <div className="hidden md:flex items-center gap-1">
                {navItems.map((item) => {
                  if (item.groups) {
                    const isDropdownOpen = openDesktopMenu === item.name;
                    return (
                      <div key={item.name} className="relative">
                        <button
                          onClick={() => toggleDesktopMenu(item.name)}
                          className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm font-bold uppercase tracking-wider transition-colors ${
                            isDropdownOpen
                              ? "text-yellow-300 bg-white/20"
                              : "text-white hover:text-yellow-200 hover:bg-white/10"
                          }`}
                        >
                          <item.icon className="h-4 w-4" />
                          {item.name}
                          <ChevronDown
                            className={`h-3 w-3 transition-transform duration-200 ${
                              isDropdownOpen ? "rotate-180" : ""
                            }`}
                          />
                        </button>

                        {/* Dropdown: labelled groups, tinted with the club's accent colour */}
                        {isDropdownOpen && (
                          <div
                            className="absolute left-0 top-full mt-2 w-60 bg-white rounded-xl shadow-2xl border border-slate-100 overflow-hidden"
                            style={{ zIndex: 99000 }}
                          >
                            {item.groups.map((g) => (
                              <div key={g.label} className="border-b border-slate-100 last:border-b-0">
                                <p
                                  className="px-4 py-1.5 text-[10px] font-black uppercase tracking-widest text-[var(--brand-ink,#06054e)]"
                                  style={{ backgroundColor: "color-mix(in srgb, var(--club-accent, #facc15) 35%, white)" }}
                                >
                                  {g.label}
                                </p>
                                {g.links.map((child) => (
                                  <Link
                                    key={child.href}
                                    href={child.href}
                                    onClick={() => setOpenDesktopMenu(null)}
                                    className={`flex items-center px-4 py-2 text-sm font-semibold hover:bg-yellow-50 hover:text-[var(--brand-ink,#06054e)] transition-colors ${
                                      pathname === child.href ? "text-[var(--brand-ink,#06054e)] bg-yellow-50" : "text-slate-700"
                                    }`}
                                  >
                                    {child.name}
                                  </Link>
                                ))}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <Link
                      key={item.name}
                      href={item.href!}
                      className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm font-bold uppercase tracking-wider transition-colors ${
                        pathname === item.href
                          ? "text-white bg-white/20"
                          : "text-white hover:text-yellow-200 hover:bg-white/10"
                      }`}
                    >
                      <item.icon className="h-4 w-4" />
                      {item.name}
                    </Link>
                  );
                })}

                {/* Clubs Button */}
                <button
                  onClick={() => setClubsDrawerOpen(true)}
                  className="flex items-center gap-2 px-3 py-2 rounded-md text-sm font-bold uppercase tracking-wider text-white hover:text-yellow-200 hover:bg-white/10 transition-colors"
                >
                  <Shield className="h-4 w-4" />
                  Clubs
                </button>

                <ThemeToggle className="ml-1" />

                {/* The public site always looks signed out; people sign in (or carry on to their dashboard) from /login */}
                <LinkButton
                  href="/login"
                  bgColor={portalTenant ? "bg-[var(--brand-accent)]" : "bg-yellow-400"}
                  textColor={portalTenant ? "text-[var(--brand-on-accent)]" : "text-[var(--brand-ink,#06054e)]"}
                  hoverBgColor={portalTenant ? "hover:brightness-110" : "hover:bg-yellow-300"}
                  hoverTextColor={portalTenant ? "hover:text-[var(--brand-on-accent)]" : "hover:text-slate-800"}
                >
                  <LogIn className="h-4 w-4" />
                  Login
                </LinkButton>
              </div>
            </div>
          </div>

          )}
          <div className="relative flex shrink-0 items-center gap-3 px-3 sm:px-4 pb-2">
            <HomeResultsTicker lines={tickerLines} fill />
            <HeaderSearch local={Boolean(portalTenant)} />
          </div>
        </nav>
      </div>

      {/* Clubs Drawer */}
      <ClubsDrawer
        open={clubsDrawerOpen}
        onClose={() => setClubsDrawerOpen(false)}
        clubs={clubs}
      />

      {/* MOBILE BACKDROP */}
      <div
        onClick={() => setIsOpen(false)}
        aria-hidden={!isOpen}
        className={`fixed inset-0 bg-black/40 backdrop-blur-sm z-[9000] transition-opacity duration-300 ${
          isOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* MOBILE DRAWER */}
      <aside
        id="public-mobile-nav"
        ref={mobileDrawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={mobileNavTitleId}
        inert={!isOpen}
        style={portalTenant ? (portalPalette(portalTenant) as React.CSSProperties) : undefined}
        className={`fixed inset-y-0 right-0 left-auto w-[280px] ${portalTenant ? "bg-[var(--brand-frame)]" : "bg-[var(--brand-frame,#06054e)]"} z-[10000] shadow-2xl rounded-bl-3xl border-l border-b border-white/10 transform transition-transform duration-300 ease-out ${
          isOpen ? "translate-x-0" : "translate-x-full"
        } md:hidden outline-none`}
      >
        <h2 id={mobileNavTitleId} className="sr-only">
          Site navigation
        </h2>
        <div className="flex flex-col py-6 px-2 pt-20">
          {navItems.map((item) => {
            const isSubOpen = openSubMenu === item.name;

            if (item.groups) {
              return (
                <div key={item.name}>
                  <button
                    type="button"
                    onClick={() => setOpenSubMenu(isSubOpen ? null : item.name)}
                    className="flex w-full items-center justify-between px-6 py-4 rounded-2xl text-slate-200 hover:text-white hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                  >
                    <div className="flex items-center gap-4">
                      <item.icon className="h-5 w-5 text-white" />
                      <span className="uppercase text-[11px] font-bold tracking-widest">
                        {item.name}
                      </span>
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${
                        isSubOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  <div
                    className="overflow-hidden transition-all duration-300"
                    style={{ maxHeight: isSubOpen ? "640px" : "0px" }}
                  >
                    <div className="ml-6 border-l border-white/20">
                      {item.groups.map((g) => (
                        <div key={g.label} className="pb-1">
                          <p className="px-6 pt-2 pb-1 text-[9px] font-black uppercase tracking-widest text-yellow-300/80">{g.label}</p>
                          {g.links.map((child) => (
                            <Link
                              key={child.href}
                              href={child.href}
                              onClick={() => setIsOpen(false)}
                              className="block px-6 py-2.5 text-[10px] uppercase font-bold tracking-wider text-slate-200 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-md"
                            >
                              {child.name}
                            </Link>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <Link
                key={item.name}
                href={item.href!}
                onClick={() => setIsOpen(false)}
                className="flex items-center gap-4 px-6 py-4 rounded-2xl text-slate-200 hover:text-white hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <item.icon className="h-5 w-5 text-white" />
                <span className="uppercase text-[11px] font-bold tracking-widest">
                  {item.name}
                </span>
              </Link>
            );
          })}

          {/* Mobile: the pages from the hamburger menu */}
          {isAssoc && groupMorePages(morePages).map((g) => (
            <div key={g.group} className="px-2 pt-2">
              <p className="px-4 pb-1 text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">{g.group}</p>
              {g.pages.map((p) => (
                <Link key={p.href} href={p.href} onClick={() => setIsOpen(false)} className="block rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/10 hover:text-white">{p.label}</Link>
              ))}
            </div>
          ))}

          {/* Mobile Clubs */}
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              setClubsDrawerOpen(true);
            }}
            className="flex items-center gap-4 px-6 py-4 rounded-2xl text-slate-200 hover:text-white hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <Shield className="h-5 w-5 text-white" />
            <span className="uppercase text-[11px] font-bold tracking-widest">
              Clubs
            </span>
          </button>

          {/* Mobile colour theme */}
          <div className="mt-2 flex items-center justify-between px-6 py-3">
            <span className="uppercase text-[11px] font-bold tracking-widest text-slate-200">
              Theme
            </span>
            <ThemeToggle />
          </div>

          {/* Mobile login: the public site always looks signed out */}
          <div className="mt-4 px-2 space-y-2">
            <Link
              href="/login"
              onClick={() => setIsOpen(false)}
              className={`flex items-center gap-4 px-6 py-4 rounded-2xl hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 ${portalTenant ? "bg-[var(--brand-accent)] text-[var(--brand-on-accent)] focus-visible:ring-offset-[var(--brand-frame)]" : "bg-[var(--brand-accent,#facc15)] text-[var(--brand-on-accent,#06054e)] hover:brightness-110 focus-visible:ring-offset-[var(--brand-ink,#06054e)]"}`}
            >
              <LogIn className="h-5 w-5" />
              <span className="uppercase text-[11px] font-bold tracking-widest">Login</span>
            </Link>
          </div>
        </div>
      </aside>
    </>
  );
}
