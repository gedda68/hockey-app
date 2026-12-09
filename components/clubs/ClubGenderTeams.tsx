import { ArrowRight } from "lucide-react";
// Public list of a club's men's (boys', masters men) or women's (girls', masters women) teams.
// Team names, grades and next game only: no player or staff names.

import Link from "next/link";
import { notFound } from "next/navigation";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { resolveClub, teamCategory, TEAM_CATEGORY_LABEL, TEAM_CATEGORY_ORDER, type TeamCategory } from "@/lib/clubs/clubPortalData";
import { loadClubMatches, nextGamesByTeam } from "@/lib/public/clubSidebar";
import { loadBuiltinPage } from "@/lib/public/clubSiteContent";
import PageSections from "@/components/clubs/PageSections";
import { matchHref } from "@/components/clubs/ClubSidebars";

const GROUPS: Record<"men" | "women", TeamCategory[]> = {
  men: ["mens", "masters-men", "junior-boys"],
  women: ["womens", "masters-women", "junior-girls"],
};
const TZ = "Australia/Brisbane";

export default async function ClubGenderTeams({ clubKey, side }: { clubKey: string; side: "men" | "women" }) {
  const db = (await clientPromise).db(dbName());
  const club = await resolveClub(db, clubKey);
  if (!club) notFound();
  const clubId = String(club.id ?? "");

  const rows = await db.collection("teams").find({ clubId, status: { $ne: "archived" } }, { projection: { teamId: 1, name: 1, displayName: 1, grade: 1, season: 1, ageCategory: 1, gender: 1 } }).toArray();
  const teams = rows
    .map((t) => ({ id: String(t.teamId), name: String(t.displayName ?? t.name ?? "Team"), grade: t.grade ? String(t.grade) : "", season: t.season ? String(t.season) : "", category: teamCategory({ ageCategory: t.ageCategory, gender: t.gender, name: t.name, grade: t.grade }) }))
    .filter((t) => GROUPS[side].includes(t.category));
  const latestSeason = teams.map((t) => t.season).sort().at(-1) ?? "";
  const current = teams.filter((t) => !latestSeason || t.season === latestSeason);

  const next = nextGamesByTeam(await loadClubMatches(db, { id: clubId, associationId: String(club.associationId ?? club.parentAssociationId ?? "") || undefined }).catch(() => []));
  const intro = await loadBuiltinPage(clubId, side === "men" ? "mens" : "womens");
  const title = side === "men" ? "Men’s teams" : "Women’s teams";
  const groups = TEAM_CATEGORY_ORDER.filter((c) => GROUPS[side].includes(c)).map((c) => [c, current.filter((t) => t.category === c)] as const).filter(([, l]) => l.length);

  return (
    <div className="space-y-6">
      <PageSections title={title} heading={intro.heading} subtitle={`${current.length} team${current.length === 1 ? "" : "s"}${latestSeason ? ` in ${latestSeason}` : ""}`} colors={{ primary: club.colors?.primaryColor || club.colors?.primary || "#06054e", secondary: club.colors?.secondaryColor || club.colors?.secondary || "#090836" }} mainLabel={intro.mainLabel || "Teams"} main={intro.html} sections={intro.sections} />
      {groups.length === 0 && <p className="rounded-3xl bg-white p-6 text-sm text-slate-500 shadow-sm ring-1 ring-slate-100">No {side === "men" ? "men’s" : "women’s"} teams are listed for this season yet.</p>}
      {groups.map(([cat, list]) => (
        <section key={cat} className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
          <h2 className="mb-3 text-sm font-black uppercase tracking-widest text-[var(--brand-ink,#06054e)]">{TEAM_CATEGORY_LABEL[cat]}</h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {list.map((t) => {
              const g = next.get(t.id);
              return (
                <li key={t.id} className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-100">
                  <p className="font-black text-slate-800">{t.name}</p>
                  {t.grade && <p className="text-xs text-slate-500">{t.grade}</p>}
                  {g && (
                    <Link href={matchHref(g.id)} className="mt-2 block truncate text-xs font-bold text-[var(--brand-ink,#06054e)] hover:underline">
                      Next: {new Date(g.when).toLocaleDateString("en-AU", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" })} · {g.home} v {g.away}
                    </Link>
                  )}
                  <Link href={`/competitions/matches?teamId=${encodeURIComponent(t.id)}`} className="mt-2 inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 hover:text-[var(--brand-ink,#06054e)] focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500">Fixtures &amp; results <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" /></Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
