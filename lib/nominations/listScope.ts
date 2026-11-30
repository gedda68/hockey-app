// lib/nominations/listScope.ts
// A nominations list asked for without naming a club must only contain the clubs the caller may see.

export type ClubAccess = (clubId: string) => Promise<boolean>;

/** Keeps the rows whose club the caller can access. One check per distinct club, not per row. */
export async function onlyAccessibleClubs<T extends object>(rows: T[], canAccess: ClubAccess): Promise<T[]> {
  const clubOf = (r: T) => String((r as { clubId?: unknown }).clubId ?? "");
  const verdict = new Map<string, boolean>();
  for (const id of new Set(rows.map(clubOf))) {
    verdict.set(id, id ? await canAccess(id).catch(() => false) : false);
  }
  return rows.filter((r) => verdict.get(clubOf(r)) === true);
}
