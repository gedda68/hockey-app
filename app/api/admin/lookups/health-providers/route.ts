// Read-only private health insurance providers for the Medical step, from the list store (the club's own list, else the platform's).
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
    const rows = activeOnly(await listItemsFor(db, "insurer", session.clubId));
    return NextResponse.json({ items: rows.map((r) => ({ id: r.id, name: r.name })) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e), items: [] }, { status: 500 });
  }
}
