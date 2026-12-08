// components/layout/TopNavbar.tsx
"use client";

import { useState, useEffect, useRef, useId } from "react";
import Link from "next/link";
import Image from "next/image";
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
import type { PublicSitePartner } from "@/lib/tenant/tenantPartners";
import { PUBLIC_NAV } from "@/lib/public/publicNav";
import { usePublicTenant } from "@/lib/contexts/PublicTenantContext";
import { LinkButton } from "@/components/ui/LinkButton";
import ClubsDrawer from "@/components/ui/ClubsDrawer";
import ThemeToggle from "@/components/theme/ThemeToggle";
import { useFocusTrap } from "@/lib/a11y/useFocusTrap";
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

export default function TopNavbar({ clubs, tickerLines = [] }: TopNavbarProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [openSubMenu, setOpenSubMenu] = useState<string | null>(null);
  const [openDesktopMenu, setOpenDesktopMenu] = useState<string | null>(null);
  const [clubsDrawerOpen, setClubsDrawerOpen] = useState(false);
  const pathname = usePathname();
  const { tenant: portalTenant } = usePublicTenant();
  const publicHeaderBannerUrl = portalTenant?.publicHeaderBannerUrl?.trim();
  const usePublicHeaderBanner = Boolean(portalTenant && publicHeaderBannerUrl);
  const isAssoc = portalTenant?.kind === "association";
  const sponsors = (portalTenant?.partners ?? []).slice(0, 6);
  // The BHA's public name is "Hockey Brisbane"; other associations show their own name.
  const headerTitle = portalTenant?.displayName === "Brisbane Hockey Association" ? "Hockey Brisbane" : (portalTenant?.displayName ?? "");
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
                : "w-full h-[var(--public-header-height)] flex flex-col bg-gradient-to-r from-green-500 via-yellow-400 to-[#06054e] transition-all duration-300 ease-out"
          }
          style={{
            // The dropdown group captions pick up the club's accent colour
            ...(portalTenant ? ({ "--club-accent": portalTenant.accentColor } as React.CSSProperties) : {}),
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
              {/* eslint-disable-next-line @next/next/no-img-element -- association logo (falls back to the BHA mark) */}
              <img src={portalTenant?.logo || "/icons/BHA-bg.png"} alt="" className="h-12 w-auto max-w-[30vw] shrink-0 rounded-lg object-contain drop-shadow sm:h-14 md:h-[4.5rem]" />
              <span className="truncate text-xl font-black uppercase leading-tight tracking-wide text-white drop-shadow sm:text-3xl md:text-4xl lg:text-5xl">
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
                {/* On the home page the menu lives in the left-hand Menu panel; elsewhere it is one button here. */}
                {pathname !== "/" && (
                  <div className="relative">
                    <button
                      onClick={() => toggleDesktopMenu("__menu")}
                      className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm font-bold uppercase tracking-wider transition-colors ${openDesktopMenu === "__menu" ? "bg-white/20 text-yellow-300" : "text-white hover:bg-white/10 hover:text-yellow-200"}`}
                      aria-expanded={openDesktopMenu === "__menu"}
                    >
                      <Menu className="h-4 w-4" />
                      Menu
                      <ChevronDown className={`h-3 w-3 transition-transform ${openDesktopMenu === "__menu" ? "rotate-180" : ""}`} />
                    </button>
                    {openDesktopMenu === "__menu" && (
                      <div className="absolute right-0 top-full mt-2 max-h-[70vh] w-64 overflow-y-auto rounded-xl border border-slate-100 bg-white shadow-2xl" style={{ zIndex: 99000 }}>
                        {navItems.flatMap((item) =>
                          item.groups
                            ? item.groups.map((g) => (
                                <div key={`${item.name}-${g.label}`} className="border-b border-slate-100 last:border-b-0">
                                  <p className="px-4 py-1.5 text-[10px] font-black uppercase tracking-widest text-[#06054e]" style={{ backgroundColor: "color-mix(in srgb, var(--club-accent, #facc15) 35%, white)" }}>{item.name} · {g.label}</p>
                                  {g.links.map((child) => (
                                    <Link key={child.href} href={child.href} onClick={() => setOpenDesktopMenu(null)} className={`flex items-center px-4 py-2 text-sm font-semibold hover:bg-yellow-50 hover:text-[#06054e] ${pathname === child.href ? "bg-yellow-50 text-[#06054e]" : "text-slate-700"}`}>{child.name}</Link>
                                  ))}
                                </div>
                              ))
                            : [<Link key={item.name} href={item.href!} onClick={() => setOpenDesktopMenu(null)} className="flex items-center border-b border-slate-100 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-yellow-50 hover:text-[#06054e]">{item.name}</Link>],
                        )}
                        <button onClick={() => { setOpenDesktopMenu(null); setClubsDrawerOpen(true); }} className="flex w-full items-center px-4 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-yellow-50 hover:text-[#06054e]">Clubs</button>
                      </div>
                    )}
                  </div>
                )}
                <ThemeToggle className="ml-1" />
                <LinkButton href="/login" bgColor="bg-yellow-400" textColor="text-[#06054e]" hoverBgColor="hover:bg-yellow-300" hoverTextColor="hover:text-slate-800">
                  <LogIn className="h-4 w-4" />
                  Login
                </LinkButton>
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
                {portalTenant?.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- remote club/assoc logos
                  <img
                    src={portalTenant.logo}
                    alt={portalTenant.displayName}
                    className="h-12 w-auto max-h-[calc(var(--public-header-height)-3.25rem)] sm:h-14 md:h-[3.75rem] max-w-[min(320px,46vw)] object-contain object-left rounded-lg bg-white/10 px-1 sm:px-1.5 py-0.5"
                  />
                ) : (
                  <Image
                    src="/icons/BHA-bg.png"
                    alt="Brisbane Hockey Association"
                    width={160}
                    height={64}
                    className="object-contain object-left h-12 w-auto max-h-[calc(var(--public-header-height)-3.25rem)] sm:h-14 md:h-[3.75rem] max-w-[min(280px,46vw)]"
                    priority
                  />
                )}
              </Link>
              <span className="hidden sm:inline font-extrabold text-white text-[10px] sm:text-xs md:text-sm uppercase tracking-wide leading-tight min-w-0 flex-1 md:max-w-[14rem] lg:max-w-[20rem] truncate">
                {portalTenant?.displayName ?? "Brisbane Hockey Association"}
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
                                  className="px-4 py-1.5 text-[10px] font-black uppercase tracking-widest text-[#06054e]"
                                  style={{ backgroundColor: "color-mix(in srgb, var(--club-accent, #facc15) 35%, white)" }}
                                >
                                  {g.label}
                                </p>
                                {g.links.map((child) => (
                                  <Link
                                    key={child.href}
                                    href={child.href}
                                    onClick={() => setOpenDesktopMenu(null)}
                                    className={`flex items-center px-4 py-2 text-sm font-semibold hover:bg-yellow-50 hover:text-[#06054e] transition-colors ${
                                      pathname === child.href ? "text-[#06054e] bg-yellow-50" : "text-slate-700"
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
                  bgColor="bg-yellow-400"
                  textColor="text-[#06054e]"
                  hoverBgColor="hover:bg-yellow-300"
                  hoverTextColor="hover:text-slate-800"
                >
                  <LogIn className="h-4 w-4" />
                  Login
                </LinkButton>
              </div>
            </div>
          </div>

          )}
          <div className="relative shrink-0 px-3 sm:px-4 pb-2">
            <HomeResultsTicker lines={tickerLines} />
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
        className={`fixed inset-y-0 right-0 left-auto w-[280px] bg-[#06054e] z-[10000] shadow-2xl rounded-bl-3xl border-l border-b border-white/10 transform transition-transform duration-300 ease-out ${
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
              className="flex items-center gap-4 px-6 py-4 rounded-2xl bg-yellow-400 text-[#06054e] hover:bg-yellow-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#06054e]"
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
