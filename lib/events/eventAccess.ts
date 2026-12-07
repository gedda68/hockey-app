// lib/events/eventAccess.ts
// Who may see and change an event: the people who cover the organisation that owns it (see lib/access/orgScope.ts).
import { NextResponse } from "next/server";
import { getFreshSession } from "@/lib/auth/sessionFreshness";
import { eventOwner, type OrgRef } from "@/lib/access/orgScope";
import { userCanAccessAssociationResource, userCanAccessClubResource } from "@/lib/auth/resourceAccessDb";

export async function sessionCoversOrgDb(org: OrgRef): Promise<boolean> {
  const session = await getFreshSession();
  if (!session) return false;
  return org.type === "association" ? userCanAccessAssociationResource(session, org.id) : userCanAccessClubResource(session, org.id);
}

const FORBIDDEN = () => NextResponse.json({ error: "Forbidden - this event belongs to another organisation" }, { status: 403 });

/** null when allowed, else the 403 to send. An event with no owner can only be changed by a super-admin. */
export async function guardEvent(event: object): Promise<NextResponse | null> {
  const owner = eventOwner(event as Parameters<typeof eventOwner>[0]);
  const session = await getFreshSession();
  if (session?.role === "super-admin") return null;
  if (!owner) return FORBIDDEN();
  return (await sessionCoversOrgDb(owner)) ? null : FORBIDDEN();
}
