import Link from "next/link";
import {
  Home,
  Shield,
  Calendar,
  CalendarDays,
  LogIn,
  Mail,
  Newspaper,
  UserRoundPlus,
} from "lucide-react";
import { buildApexSiteOrigin } from "@/lib/tenant/subdomainUrls";
import ThemeToggle from "@/components/theme/ThemeToggle";

export type ClubShell = {
  id?: string;
  name?: string;
  shortName?: string;
  established?: string;
  logo?: string;
  colors?: { primary?: string; secondary?: string };
};

/** Club logo, name and public menu. On the club's own portal it is the sticky top bar. */
export default function ClubBanner({
  club,
  routeSlug,
  onClubPortal = false,
}: {
  club: ClubShell;
  routeSlug: string;
  onClubPortal?: boolean;
}) {
  const primaryColor = club.colors?.primary || "#06054e";
  const secondaryColor = club.colors?.secondary || "#090836";
  const apexOrigin = buildApexSiteOrigin();
  const homeUrl = onClubPortal ? apexOrigin : `${apexOrigin}/clubs`;

  return (
    <header
        className={`shadow-lg ${onClubPortal ? "sticky top-0 z-[1000]" : ""}`}
        style={{
          background: `linear-gradient(135deg, ${primaryColor} 0%, ${secondaryColor} 100%)`,
        }}
      >
        <div className={`max-w-7xl mx-auto px-8 ${onClubPortal ? "py-4" : "py-6"}`}>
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
              {onClubPortal && <ThemeToggle />}
              <Link
                href={homeUrl}
                className="p-2 bg-white/10 hover:bg-white/20 rounded-xl transition-all"
                title={onClubPortal ? "Main site" : "All clubs"}
                aria-label={onClubPortal ? "Main site" : "All clubs"}
              >
                <Home className="text-white" size={24} />
              </Link>
            </div>
          </div>

          {/* Public menu only: no member lists or settings here (staff sign in through Club login) */}
          <nav className={`mt-3 flex gap-2 overflow-x-auto pb-1`} aria-label="Club site">
            <NavLink href={`/clubs/${routeSlug}`} icon={<Shield size={18} />}>Home</NavLink>
            <NavLink href="/news" icon={<Newspaper size={18} />}>News</NavLink>
            <NavLink href={`/competitions/matches?clubId=${encodeURIComponent(club.id ?? routeSlug)}`} icon={<Calendar size={18} />}>Fixtures</NavLink>
            <NavLink href="/competitions/events" icon={<CalendarDays size={18} />}>Events</NavLink>
            <NavLink href={`/clubs/${routeSlug}/register`} icon={<UserRoundPlus size={18} />}>Join</NavLink>
            <NavLink href={`/clubs/${routeSlug}/contact`} icon={<Mail size={18} />}>Contact</NavLink>
            <NavLink href="/login" icon={<LogIn size={18} />}>Club login</NavLink>
          </nav>
        </div>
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
      className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl font-bold transition-all whitespace-nowrap"
    >
      {icon}
      {children}
    </Link>
  );
}
