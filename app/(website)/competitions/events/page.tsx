// app/(website)/competitions/events/page.tsx
// The full events calendar on association and main sites; a club's own site gets a simple list of its upcoming events.

import EventsCalendarPage from "@/components/events/EventsCalendarPage";
import ClubEventsPublic from "@/components/clubs/ClubEventsPublic";
import ClubPageExtras from "@/components/clubs/ClubPageExtras";
import { loadPublicTenantFromIncomingHost } from "@/lib/tenant/serverTenant";

export const dynamic = "force-dynamic";

export default async function EventsPage() {
  const tenant = await loadPublicTenantFromIncomingHost();
  if (tenant?.kind === "club" && tenant.pathSlug) return <><ClubPageExtras clubKey={tenant.pathSlug} pageKey="events" /><ClubEventsPublic clubKey={tenant.pathSlug} /></>;
  return <EventsCalendarPage />;
}
