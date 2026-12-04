// Read-only membership types and roles for the member Membership step, from the list store (the club's own
// lists, else the platform's). Any signed-in admin may read it; they are managed under Configuration → Lists.

import { dbName } from "@/lib/dbName";
import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { activeOnly, listItemsFor } from "@/lib/registration/listCompat";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = (await clientPromise).db(dbName());
    const [types, roles] = await Promise.all([listItemsFor(db, "membershipType", session.clubId), listItemsFor(db, "membershipRole", session.clubId)]);
    const pick = (r: { id: string; name: string; description?: string }) => ({ id: r.id, name: r.name, ...(r.description ? { description: r.description } : {}) });
    return NextResponse.json({
      membershipTypes: activeOnly(types).map(pick),
      roles: activeOnly(roles).map(pick),
      // Every role, including switched-off ones, so roles already saved on a member show their name.
      allRoles: roles.map(pick),
      sources: { membershipTypes: "club_option_lists", roles: "club_option_lists" },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e), membershipTypes: [], roles: [] }, { status: 500 });
  }
}
