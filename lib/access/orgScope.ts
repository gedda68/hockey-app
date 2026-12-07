// lib/access/orgScope.ts
// THE rule for "does this login cover this organisation?". Every API that acts on a club's or an association's
// data answers through here (userCanAccessClubResource / userCanAccessAssociationResource, requireResourceAccess
// and the events routes all call it), so one change, and one set of tests, covers them all.
//
//   super-admin / a global role   → every organisation
//   association role              → that association, and the clubs that belong to it (the caller supplies the club's parent)
//   club role                     → that club only (by id or by slug)
//   anything else                 → no
//
// Only the ACTIVE role and organisation count (the session's role, clubId and associationId). The session also keeps
// the list of roles it was signed in with, and a person who switches organisation keeps that old list; a role they
// held somewhere else must never widen what they can reach while acting here, so it is ignored.
// Pure: no database. Roles and what they may do inside an organisation are decided elsewhere (areaGuard, requireRole).

import { ASSOC_SCOPED_ROLES, type AdminRouteScopedRole } from "@/lib/auth/adminRouteAccess";

export interface ScopeSession {
  role: string;
  scopedRoles?: AdminRouteScopedRole[];
  associationId?: string | null;
  clubId?: string | null;
  clubSlug?: string | null;
}

export type OrgRef = { type: "club" | "association"; id: string };

/** Association-level roles that, held for an association, also cover the clubs under it. */
const ASSOC_COVERS_CLUBS = new Set(["association-admin"]);

export function sessionCoversOrg(s: ScopeSession | null | undefined, org: OrgRef, clubParentAssociationId?: string | null): boolean {
  if (!s || !org.id) return false;
  if (s.role === "super-admin") return true;
  // A global entry counts only when it is for the role being used right now.
  if ((s.scopedRoles ?? []).some((r) => r.scopeType === "global" && r.role === s.role)) return true;

  if (org.type === "association") {
    // A club login also carries its association's id (to know where it sits); that must not make it an association login.
    if (s.associationId && s.associationId === org.id && ASSOC_SCOPED_ROLES.includes(s.role)) return true;
    return false;
  }

  // club
  if ((s.clubId && s.clubId === org.id) || (s.clubSlug && s.clubSlug === org.id)) return true;
  if (clubParentAssociationId && ASSOC_COVERS_CLUBS.has(s.role) && s.associationId === clubParentAssociationId) return true;
  return false;
}

/** An event belongs to the organisation named in `organization`; a team's event belongs to the team's club. */
export function eventOwner(e: { organization?: { type?: string; id?: string; clubId?: string }; references?: { clubId?: string; associationId?: string } }): OrgRef | null {
  const o = e.organization;
  if (o?.type === "club" && o.id) return { type: "club", id: String(o.id) };
  if (o?.type === "association" && o.id) return { type: "association", id: String(o.id) };
  if (o?.type === "team") {
    const club = o.clubId ?? e.references?.clubId;
    if (club) return { type: "club", id: String(club) };
  }
  return null;
}
