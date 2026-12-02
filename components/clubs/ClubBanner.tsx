import Link from "next/link";
import {
  Home,
  Info,
  Mars,
  Shield,
  ShoppingBag,
  Venus,
  Calendar,
  CalendarDays,
  LogIn,
  Mail,
  Newspaper,
  UserRoundPlus,
} from "lucide-react";
import HomeResultsTicker, { type TickerLine } from "@/components/website/home/HomeResultsTicker";
import ThemeToggle from "@/components/theme/ThemeToggle";

export type ClubShell = {
  id?: string;
  name?: string;
  shortName?: string;
  established?: string;
  logo?: string;
  colors?: { primary?: string; secondary?: string };
};

/** The club's top banner on every public club page: logo, name, menu, theme toggle and a home icon to its association. */
export default function ClubBanner({
  club,
  routeSlug,
  home,
  tickerLines = [],
}: {
  club: ClubShell;
  routeSlug: string;
  /** Main page of the association the club reports to */
  home: { url: string; label: string };
  /** Latest results for the live ticker along the bottom of the banner */
  tickerLines?: TickerLine[];
}) {
  const primaryColor = club.colors?.primary || "#06054e";
  const secondaryColor = club.colors?.secondary || "#090836";

  return (
    <header
        className="shadow-lg"
        style={{
          background: `linear-gradient(135deg, ${primaryColor} 0%, ${secondaryColor} 100%)`,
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
            <NavLink href={`/clubs/${routeSlug}`} icon={<Shield size={18} />}>Home</NavLink>
            <NavLink href="/news" icon={<Newspaper size={18} />}>News</NavLink>
            <NavLink href={`/clubs/${routeSlug}/mens`} icon={<Mars size={18} />}>Mens</NavLink>
            <NavLink href={`/clubs/${routeSlug}/womens`} icon={<Venus size={18} />}>Womens</NavLink>
            <NavLink href={`/competitions/matches?clubId=${encodeURIComponent(club.id ?? routeSlug)}`} icon={<Calendar size={18} />}>Fixtures</NavLink>
            <NavLink href="/competitions/events" icon={<CalendarDays size={18} />}>Events</NavLink>
            <NavLink href={`/clubs/${routeSlug}/info`} icon={<Info size={18} />}>Info</NavLink>
            <NavLink href={`/clubs/${routeSlug}/shop`} icon={<ShoppingBag size={18} />}>Shop</NavLink>
            <NavLink href={`/clubs/${routeSlug}/register`} icon={<UserRoundPlus size={18} />}>Join</NavLink>
            <NavLink href={`/clubs/${routeSlug}/contact`} icon={<Mail size={18} />}>Contact</NavLink>
            <NavLink href="/login" icon={<LogIn size={18} />}>Club login</NavLink>
          </nav>
        </div>
        {tickerLines.length > 0 && (
          <div className="px-3 sm:px-4 pb-2">
            <HomeResultsTicker lines={tickerLines} />
          </div>
        )}
      </header>
  );
}

function NavLink({
  href,
  icon,
  children,
}: {
  href: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-1 px-2 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-bold transition-all whitespace-nowrap [&_svg]:h-3.5 [&_svg]:w-3.5"
    >
      {icon}
      {children}
    </Link>
  );
}
