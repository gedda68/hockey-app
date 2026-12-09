// lib/rep/rosterScope.ts
// Representative rosters belong to one association. An association's staff only ever read and change their own
// rosters; the public site shows only the rosters of the association whose site it is. A sign-in with no
// association (a platform administrator) sees everything and says which association a new roster is for.

export type RosterScopeUser = { associationId?: string | null } | null | undefined;

/** Mongo filter limiting rosters to the signed-in person's association (empty for a platform administrator). */
export function rosterScope(user: RosterScopeUser): { associationId?: string } {
  const id = String(user?.associationId ?? "").trim();
  return id ? { associationId: id } : {};
}

/** The association a roster written by this person belongs to. */
export function rosterOwner(user: RosterScopeUser, requested?: unknown): string | null {
  const own = String(user?.associationId ?? "").trim();
  if (own) return own;
  const asked = typeof requested === "string" ? requested.trim() : "";
  return asked || null;
}
