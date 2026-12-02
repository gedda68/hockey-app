// Simple public fixtures list for a club's own site: every upcoming game for all the club's teams (all grades,
// men's and women's), by day. Each game links to its match page. No filters or downloads.

import Link from "next/link";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { resolveSiteClub, type SiteMatch } from "@/lib/public/clubSite";
import { loadClubMatches } from "@/lib/public/clubSidebar";
import { matchHref } from "@/components/clubs/ClubSidebars";
import { upcomingWeek } from "@/lib/public/weekWindow";
import { readableOn } from "@/lib/public/colour";

const TZ = "Australia/Brisbane";
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-AU", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

export default async function ClubFixturesPublic({ clubKey }: { clubKey: string }) {
  const db = (await clientPromise).db(dbName());
  const club = await resolveSiteClub(db, clubKey);
  const all = club ? await loadClubMatches(db, club).catch(() => [] as SiteMatch[]) : [];
  // Just the coming week's games (the week of the club's next game, so there is always something to show).
  const week = upcomingWeek(all.filter((m) => m.homeScore == null), new Date());
  const upcoming: SiteMatch[] = week.games;
  const bg = club?.colors.primary ?? "#06054e";
  const fg = readableOn(bg);
  const weekLabel = week.weekStart == null ? "" : week.isThisWeek ? "This week" : `Week of ${new Date(week.weekStart + 3_600_000).toLocaleDateString("en-AU", { timeZone: TZ, day: "numeric", month: "long" })}`;
  const days = new Map<string, SiteMatch[]>();
  for (const m of upcoming) days.set(dayKey(m.when), [...(days.get(dayKey(m.when)) ?? []), m]);

  return (
    <div className="space-y-6">
      <header className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
        <h1 className="text-3xl font-black text-[#06054e]">Fixtures</h1>
        <p className="mt-1 text-sm font-semibold text-slate-500">{weekLabel ? `${weekLabel} · ` : ""}all our teams · {upcoming.length} game{upcoming.length === 1 ? "" : "s"}</p>
      </header>
      {days.size === 0 && <p className="rounded-3xl bg-white p-6 text-sm text-slate-500 shadow-sm ring-1 ring-slate-100">No upcoming games are scheduled yet.</p>}
      {[...days].map(([day, games]) => (
        <section key={day} className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
          <h2 className="mb-3 text-sm font-black uppercase tracking-widest text-[#06054e]">{day}</h2>
          <ul className="space-y-2">
            {games.map((m) => (
              <li key={m.id}>
                <Link href={matchHref(m.id)} style={{ backgroundColor: bg, color: fg }} className="flex items-center gap-4 rounded-2xl px-4 py-3 shadow-sm transition hover:brightness-110">
                  <span className="w-16 shrink-0 text-sm font-black tabular-nums">{time(m.when)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{m.home} <span className="font-normal opacity-60">v</span> {m.away}</span>
                    <span className="block truncate text-xs opacity-75">{m.division}{m.round ? ` · ${m.round}` : ""}{m.venue ? ` · ${m.venue}` : ""}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
