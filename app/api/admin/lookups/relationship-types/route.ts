// Read-only list of relationship types for forms (member edit, emergency contacts), from the list store
// (the club's own list, else the platform's). Managed under Configuration → Lists.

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
    const rows = activeOnly(await listItemsFor(db, "relationship", session.clubId));
    return NextResponse.json({ source: "club_option_lists", items: rows.map((r, i) => ({ id: r.id, name: r.name, isActive: true, displayOrder: i + 1 })) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e), items: [] }, { status: 500 });
  }
}
