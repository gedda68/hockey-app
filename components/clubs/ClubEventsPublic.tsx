// Simple public events list for a club's own site: the club's and its association's upcoming events. Read-only:
// no filters, no calendar, and no way to add, edit or delete events (that is done in the admin area).

import Link from "next/link";
import { CalendarDays, MapPin } from "lucide-react";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { queryEvents, resolveSiteClub, type SiteEvent } from "@/lib/public/clubSite";

const TZ = "Australia/Brisbane";
const when = (iso: string) => (iso ? new Date(iso).toLocaleString("en-AU", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");

function EventList({ title, events }: { title: string; events: SiteEvent[] }) {
  return (
    <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-black uppercase tracking-widest text-[#06054e]"><CalendarDays size={16} />{title}</h2>
      {events.length === 0 ? <p className="text-sm text-slate-500">Nothing scheduled yet.</p> : (
        <ul className="space-y-2">
          {events.map((e) => (
            <li key={e.id}>
              <Link href={`/competitions/events/${encodeURIComponent(e.slug ?? e.id)}`} className="block rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-slate-100 transition hover:bg-slate-100">
                <p className="font-bold text-slate-800">{e.title}</p>
                <p className="text-xs font-semibold text-[#06054e]">{when(e.start)}</p>
                {e.location && <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500"><MapPin size={12} />{e.location}</p>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function ClubEventsPublic({ clubKey }: { clubKey: string }) {
  const db = (await clientPromise).db(dbName());
  const club = await resolveSiteClub(db, clubKey);
  const now = new Date();
  const [own, assoc] = club
    ? await Promise.all([
        queryEvents(db, [{ "organization.id": club.id }, { "organization.clubId": club.id }, { "references.clubId": club.id }], now, 50).catch(() => []),
        club.associationId
          ? queryEvents(db, [{ "organization.id": club.associationId }, { "references.associationId": club.associationId, calendarPropagation: { $in: ["global", "association", "club"] } }], now, 50).catch(() => [])
          : Promise.resolve([] as SiteEvent[]),
      ])
    : [[], []];
  return (
    <div className="space-y-6">
      <header className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100"><h1 className="text-3xl font-black text-[#06054e]">Events</h1><p className="mt-1 text-sm font-semibold text-slate-500">Upcoming events</p></header>
      <EventList title="Club events" events={own} />
      {club?.associationName && <EventList title={`From ${club.associationName}`} events={assoc} />}
    </div>
  );
}
