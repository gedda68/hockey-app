// The standard heading for a main page: the same coloured banner as "Men's Information" (title, optional small line, optional
// buttons underneath). It takes the club's colours from the page frame (--banner-from / --banner-to) and falls back to navy.
// No hooks, so it works in server and client pages alike.

import BackLink from "@/components/ui/BackLink";

export default function PageBanner({
  title, subtitle, kicker, back, badges, imageUrl, flat, children, className = "",
}: {
  title: React.ReactNode; subtitle?: React.ReactNode; kicker?: string;
  /** A Back button inside the banner, top right (use on sub pages). */
  back?: { href?: string; onClick?: () => void; label: React.ReactNode };
  /** A row of small badges above the title (status, category). */
  badges?: React.ReactNode;
  /** A photo behind the heading (darkened so the text stays readable). */
  imageUrl?: string;
  /** No rounded corners or shadow, for a banner that is the top of a bigger card. */
  flat?: boolean;
  children?: React.ReactNode; className?: string;
}) {
  const gradient = "linear-gradient(135deg, var(--banner-from, #06054e) 0%, var(--banner-to, #090836) 100%)";
  const background = imageUrl ? `linear-gradient(180deg, rgba(0,0,0,0.35), rgba(0,0,0,0.75)), url("${imageUrl.replace(/"/g, "%22")}") center / cover` : gradient;
  return (
    <header
      className={`${flat ? "" : "rounded-3xl shadow-sm"} px-6 pb-5 pt-6 text-white ${className}`}
      style={{ background }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {badges && <div className="mb-3 flex flex-wrap gap-2">{badges}</div>}
          {kicker && <p className="text-xs font-black uppercase tracking-widest text-white/70">{kicker}</p>}
          <h1 className="text-3xl font-black">{title}</h1>
          {subtitle && <p className="mt-1 text-sm font-semibold text-white/80">{subtitle}</p>}
        </div>
        {back && <BackLink tone="onDark" href={back.href} onClick={back.onClick}>{back.label}</BackLink>}
      </div>
      {children && <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div>}
    </header>
  );
}
