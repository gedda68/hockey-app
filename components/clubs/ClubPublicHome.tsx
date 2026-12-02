/* eslint-disable @next/next/no-img-element -- news, gallery and sponsor images are remote URLs set by the club */
// components/clubs/ClubPublicHome.tsx
// A club's public home page. Generic and safe for anyone: latest results, next games, news, events, the parent
// association's events and open nominations, sponsors, photos, useful links and the club's published contacts.
// No member lists, counts or management tools; staff reach those through the club login.

import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, Camera, Handshake, Mail, Newspaper, Trophy, UserRoundPlus } from "lucide-react";
import { loadClubSiteData, type SiteEvent, type SiteMatch } from "@/lib/public/clubSite";
import type { PublicTenantPayload } from "@/lib/tenant/portalHost";

const TZ = "Australia/Brisbane";
const day = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-AU", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }) : "");
const dayTime = (iso: string) => (iso ? new Date(iso).toLocaleString("en-AU", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

function Section({ id, icon, title, action, children }: { id?: string; icon: React.ReactNode; title: string; action?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-[#06054e]">{icon}{title}</h2>
        {action && <Link href={action.href} className="text-xs font-black uppercase tracking-wide text-slate-500 hover:text-[#06054e]">{action.label} →</Link>}
      </div>
      {children}
    </section>
  );
}

function MatchRow({ m }: { m: SiteMatch }) {
  const done = m.homeScore != null && m.awayScore != null;
  const us = m.ours === "home" ? m.homeScore : m.awayScore;
  const them = m.ours === "home" ? m.awayScore : m.homeScore;
  const outcome = !done ? "" : (us as number) > (them as number) ? "W" : (us as number) < (them as number) ? "L" : "D";
  return (
    <li className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2.5 text-sm">
      {done && <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black text-white ${outcome === "W" ? "bg-emerald-600" : outcome === "L" ? "bg-rose-600" : "bg-slate-500"}`}>{outcome}</span>}
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold text-slate-800">{m.home} <span className="font-normal text-slate-400">v</span> {m.away}</p>
        <p className="truncate text-xs text-slate-500">{m.division}{m.round ? ` · ${m.round}` : ""} · {done ? day(m.when) : dayTime(m.when)}{m.venue && !done ? ` · ${m.venue}` : ""}</p>
      </div>
      {done && <span className="shrink-0 font-black tabular-nums text-[#06054e]">{m.homeScore}–{m.awayScore}</span>}
    </li>
  );
}

function EventRow({ e }: { e: SiteEvent }) {
  return (
    <li className="flex gap-3 rounded-xl bg-slate-50 px-3 py-2.5 text-sm">
      <span className="w-16 shrink-0 text-xs font-black uppercase text-[#06054e]">{day(e.start)}</span>
      <span className="min-w-0"><span className="block truncate font-bold text-slate-800">{e.title}</span>{e.location && <span className="block truncate text-xs text-slate-500">{e.location}</span>}</span>
    </li>
  );
}

export default async function ClubPublicHome({ clubKey, tenant }: { clubKey: string; tenant: PublicTenantPayload | null }) {
  const data = await loadClubSiteData(clubKey, tenant);
  if (!data) notFound();
  const { club } = data;
  if (tenant?.kind === "club" && tenant.id !== club.id) notFound();
  if (tenant?.kind === "association" && club.associationId !== tenant.id) notFound();

  const base = `/clubs/${encodeURIComponent(club.slug)}`;
  const fixturesHref = `/competitions/matches?clubId=${encodeURIComponent(club.id)}`;
  const links = [
    { href: `${base}/register`, label: "Join the club", note: "Register to play" },
    { href: "/play", label: "Play hockey", note: "Pathways for all ages" },
    { href: fixturesHref, label: "Fixtures & results", note: "Every grade" },
    { href: "/competitions/standings", label: "Ladders", note: "Where we sit" },
    { href: `${base}/volunteer-duties`, label: "Volunteer", note: "Help out on game day" },
    { href: "/officials", label: "Umpire or coach", note: "Get involved" },
    { href: "/privacy", label: "Privacy", note: "How we look after your information" },
    { href: `${base}/contact`, label: "Contact us", note: "Get in touch" },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-8">
      {/* Welcome */}
      <section className="grid gap-4 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100 md:grid-cols-[1fr_auto] md:items-center">
        <div>
          <p className="text-xs font-black uppercase tracking-widest text-slate-400">Welcome to</p>
          <h2 className="mt-1 text-3xl font-black text-[#06054e]">{club.name}</h2>
          {club.tagline && <p className="mt-1 font-bold italic text-slate-500">{club.tagline}</p>}
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600">
            {club.about ?? `${club.name} is a hockey club${club.associationName ? ` in ${club.associationName}` : ""}. Find our latest results, news and events below, or join us for the season.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 md:flex-col">
          <Link href={`${base}/register`} className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-black uppercase tracking-wide text-white shadow" style={{ backgroundColor: club.colors.primary }}><UserRoundPlus size={16} />Join the club</Link>
          <Link href="/login" className="inline-flex items-center justify-center rounded-xl border-2 border-slate-200 px-5 py-3 text-sm font-black uppercase tracking-wide text-[#06054e] hover:bg-slate-50">Club login</Link>
        </div>
      </section>

      {/* Nominations from the parent association */}
      {data.nominations.length > 0 && (
        <section className="rounded-3xl border-2 border-emerald-200 bg-emerald-50 p-5">
          <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-emerald-900"><Trophy size={16} />Nominations open</h2>
          <ul className="mt-3 grid gap-2 md:grid-cols-2">
            {data.nominations.map((n) => (
              <li key={n.id} className="flex items-center justify-between gap-3 rounded-xl bg-white px-4 py-3 text-sm">
                <span className="min-w-0"><span className="block truncate font-bold text-slate-800">{n.title}</span><span className="block text-xs text-slate-500">{n.scopeName} · closes {day(n.closeDate)}</span></span>
                <Link href="/nominate" className="shrink-0 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-black uppercase text-white hover:bg-emerald-800">Nominate</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
      {data.gallery.length > 0 && (
        <Section id="gallery" icon={<Camera size={16} />} title="Photos">
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:grid-rows-2">
            {data.gallery.slice(0, 5).map((src, i) => (
              <li key={src} className={`overflow-hidden rounded-xl bg-slate-100 ${i === 0 ? "col-span-2 row-span-2" : ""}`}>
                <img src={src} alt="" loading={i === 0 ? "eager" : "lazy"} className={`w-full object-cover ${i === 0 ? "h-full min-h-[16rem]" : "h-28 sm:h-full"}`} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {data.news.length > 0 && (
        <Section id="news" icon={<Newspaper size={16} />} title="Club news" action={{ href: "/news", label: "All news" }}>
          <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {data.news.map((n) => (
              <li key={n.id}>
                <Link href={`/news/${encodeURIComponent(n.id)}`} className="group flex h-full flex-col overflow-hidden rounded-2xl bg-slate-50 ring-1 ring-slate-100 transition hover:shadow-md">
                  {n.image && <img src={n.image} alt="" className="h-36 w-full object-cover" />}
                  <div className="p-4"><p className="font-black text-[#06054e] group-hover:underline">{n.title}</p>{n.date && <p className="mt-0.5 text-xs text-slate-400">{day(n.date)}</p>}{n.snippet && <p className="mt-2 line-clamp-3 text-sm text-slate-600">{n.snippet}</p>}</div>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {(data.events.length > 0 || data.associationEvents.length > 0) && (
        <div className="grid gap-6 lg:grid-cols-2">
          {data.events.length > 0 && <Section id="events" icon={<CalendarDays size={16} />} title="Club events" action={{ href: "/competitions/events", label: "Calendar" }}><ul className="space-y-2">{data.events.map((e) => <EventRow key={e.id} e={e} />)}</ul></Section>}
          {data.associationEvents.length > 0 && <Section icon={<CalendarDays size={16} />} title={club.associationName ? `From ${club.associationName}` : "From the association"} action={{ href: "/competitions/events", label: "Calendar" }}><ul className="space-y-2">{data.associationEvents.map((e) => <EventRow key={e.id} e={e} />)}</ul></Section>}
        </div>
      )}

      {data.sponsors.length > 0 && (
        <Section id="sponsors" icon={<Handshake size={16} />} title="Our sponsors and partners">
          <ul className="flex flex-wrap items-center gap-4">
            {data.sponsors.map((s) => {
              const inner = s.logoUrl
                ? <img src={s.logoUrl} alt={s.name} className="h-14 w-auto max-w-[160px] object-contain" />
                : <span className="text-sm font-black text-slate-700">{s.name}</span>;
              return <li key={s.name} className="rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-100">{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer sponsored" aria-label={s.name}>{inner}</a> : inner}</li>;
            })}
          </ul>
        </Section>
      )}

      <Section id="links" icon={<UserRoundPlus size={16} />} title="Useful links">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {links.map((l) => (
            <li key={l.label}><Link href={l.href} className="block h-full rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-100 transition hover:bg-white hover:shadow-md"><span className="block font-black text-[#06054e]">{l.label}</span><span className="block text-xs text-slate-500">{l.note}</span></Link></li>
          ))}
        </ul>
      </Section>

      {data.contacts.length > 0 && (
        <Section id="contact" icon={<Mail size={16} />} title="Contacts" action={{ href: `${base}/contact`, label: "Contact page" }}>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.contacts.map((c) => (
              <li key={c.id} className="rounded-xl bg-slate-50 px-4 py-3 text-sm">
                <p className="font-black text-slate-800">{c.name}</p>
                {c.position && <p className="text-xs text-slate-500">{c.position}</p>}
                <div className="mt-1 space-y-0.5">
                  {c.email && <a className="block truncate text-[#06054e] hover:underline" href={`mailto:${c.email}`}>{c.email}</a>}
                  {c.phone && <a className="block text-[#06054e] hover:underline" href={`tel:${c.phone}`}>{c.phone}</a>}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}
        </div>
        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start" aria-label="Results and fixtures">
          {data.results.length > 0 && (
            <Section id="results" icon={<Trophy size={16} />} title="Latest results" action={{ href: fixturesHref, label: "All" }}>
              <ul className="space-y-2">{data.results.map((m) => <MatchRow key={m.id} m={m} />)}</ul>
            </Section>
          )}
          {data.next.length > 0 && (
            <Section id="fixtures" icon={<CalendarDays size={16} />} title="Next games" action={{ href: fixturesHref, label: "Full fixture" }}>
              <ul className="space-y-2">{data.next.map((m) => <MatchRow key={m.id} m={m} />)}</ul>
            </Section>
          )}
        </aside>
      </div>
    </div>
  );
}
