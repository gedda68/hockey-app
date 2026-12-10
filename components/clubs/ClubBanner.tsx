import Link from "next/link";
import {
  FileText,
  Home,
  Info,
  Mars,
  Shield,
  ShoppingBag,
  Venus,
  Calendar,
  CalendarDays,
  Link2,
  LogIn,
  Mail,
  Newspaper,
  UserRoundPlus,
} from "lucide-react";
import HeaderSearch from "@/components/website/HeaderSearch";
import HomeResultsTicker, { type TickerLine } from "@/components/website/home/HomeResultsTicker";
import { resolveNav, type NavItem } from "@/lib/public/clubSiteMenu";
import ThemeToggle from "@/components/theme/ThemeToggle";

export type ClubShell = {
  id?: string;
  name?: string;
  shortName?: string;
  established?: string;
  logo?: string;
  colors?: { primary?: string; secondary?: string };
};

const NAV_ICONS: Record<NavItem["key"], React.ReactNode> = {
  home: <Shield size={18} />, news: <Newspaper size={18} />, mens: <Mars size={18} />, womens: <Venus size={18} />,
  fixtures: <Calendar size={18} />, events: <CalendarDays size={18} />, info: <Info size={18} />, shop: <ShoppingBag size={18} />,
  join: <UserRoundPlus size={18} />, contact: <Mail size={18} />, login: <LogIn size={18} />, custom: <FileText size={18} />, link: <Link2 size={18} />,
};

/** The club's top banner on every public club page: logo, name, menu, theme toggle and a home icon to its association. */
export default function ClubBanner({
  club,
  routeSlug,
  home,
  tickerLines = [],
  nav,
  headerImageUrl,
}: {
  club: ClubShell;
  routeSlug: string;
  /** Main page of the association the club reports to */
  home: { url: string; label: string };
  /** Latest results for the live ticker along the bottom of the banner */
  tickerLines?: TickerLine[];
  /** Menu with the club's own names (defaults to the standard menu) */
  nav?: NavItem[];
  /** Optional picture behind the banner */
  headerImageUrl?: string;
}) {
  const primaryColor = club.colors?.primary || "#06054e";
  const secondaryColor = club.colors?.secondary || "#090836";
  const items = nav ?? resolveNav({ menu: {} }, [], routeSlug, club.id ?? "");
  const gradient = `linear-gradient(135deg, ${primaryColor} 0%, ${secondaryColor} 100%)`;
  const overlay = `linear-gradient(135deg, ${primaryColor}d9 0%, ${secondaryColor}d9 100%)`;

  return (
    <header
        className="shadow-lg"
        style={{
          background: headerImageUrl ? `${overlay}, url("${headerImageUrl}") center / cover no-repeat` : gradient,
        }}
      >
        <div className={`max-w-7xl mx-auto px-8 py-4`}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-4">
              {club.logo && (
                <img
                  src={club.logo}
                  alt={club.name || ""}
                  className="w-16 h-16 object-contain bg-white rounded-lg p-2"
                />
              )}
              <div>
                <h1 className="text-3xl font-black text-white uppercase">
                  {club.name}
                </h1>
                <p className="text-white/80 text-sm mt-1">
                  {club.shortName} • Est. {club.established || "N/A"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <ThemeToggle />
              <Link
                href={home.url}
                className="p-2 bg-white/10 hover:bg-white/20 rounded-xl transition-all"
                title={`Back to ${home.label}`}
                aria-label={`Back to ${home.label}`}
              >
                <Home className="text-white" size={24} />
              </Link>
            </div>
          </div>

          {/* Public menu only: no member lists or settings here (staff sign in through Club login) */}
          <nav className="mx-auto mt-3 flex w-fit max-w-full flex-nowrap gap-1 overflow-x-auto" aria-label="Club site">
            {items.map((i) => (
              <NavLink key={`${i.key}-${i.href}`} href={i.href} icon={NAV_ICONS[i.key]} newTab={i.newTab}>{i.label}</NavLink>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3 px-3 sm:px-4 pb-2">
          {tickerLines.length > 0 ? <HomeResultsTicker lines={tickerLines} fill /> : <div className="flex-1" />}
          <HeaderSearch action={`/clubs/${routeSlug}/search`} placeholder="Search this club" local />
        </div>
      </header>
  );
}

function NavLink({
  href,
  icon,
  newTab,
  children,
}: {
  href: string;
  icon: React.ReactNode;
  newTab?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="flex items-center gap-1 px-2 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-bold transition-all whitespace-nowrap [&_svg]:h-3.5 [&_svg]:w-3.5"
    >
      {icon}
      {children}
    </Link>
  );
}
