// lib/registrations/activeRegistrations.ts
// Who is registered for a season. Registrations are recorded in `club-registrations` (the sign-up form, the club's
// Registrations page and the backfill all use it); an older `registrations` collection may still hold earlier ones.
// Anything that asks "is this person registered?" reads both, so it is never answered from an empty collection.
import type { Db, Filter, Document } from "mongodb";

type Doc = Record<string, unknown>;

const ACTIVE = ["active", "Active", "financial", "Financial"];
const COLLECTIONS = ["club-registrations", "registrations"] as const;

/** Season as a number and as a string, as both have been stored. */
export const seasonKeys = (year: number | string): (number | string)[] => [Number(year), String(year)];

/** Active registrations matching `filter` (members, clubs, season...), from both collections, one per person and club. */
export async function findActiveRegistrations(db: Db, filter: Filter<Document>, projection: Doc = { memberId: 1, clubId: 1, roleIds: 1, roleId: 1, status: 1, seasonYear: 1 }, limit = 100000): Promise<Doc[]> {
  const out = new Map<string, Doc>();
  for (const col of COLLECTIONS) {
    const rows = (await db.collection(col).find({ ...filter, status: { $in: ACTIVE } }, { projection }).limit(limit).toArray()) as Doc[];
    for (const r of rows) {
      const key = `${String(r.memberId ?? "")}|${String(r.clubId ?? "")}|${String(r.seasonYear ?? "")}`;
      if (!out.has(key)) out.set(key, r);
    }
  }
  return [...out.values()];
}

/** How many people are registered (a person in two clubs counts once). */
export async function countActiveRegistered(db: Db, filter: Filter<Document>): Promise<number> {
  const rows = await findActiveRegistrations(db, filter, { memberId: 1 });
  return new Set(rows.map((r) => String(r.memberId ?? ""))).size;
}
