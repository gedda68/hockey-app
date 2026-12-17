// Build / validate persona switches for multi-role users (JWT session refresh).

import { legacyAssignmentsFor } from "@/lib/access/matrix";
import { blueCardStatus } from "@/lib/members/blueCard";
import { normalizeMemberRoles } from "@/lib/auth/memberRoles";
import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import type { SessionData, ScopedRole } from "@/lib/auth/session";
import { numericLevelToString, ROLE_DEFINITIONS, type UserRole } from "@/lib/types/roles";
import type { AssociationLevel } from "@/lib/types/roles";
import { generateSlug } from "@/lib/utils/slug";
import { applyPortalSubdomainToSession } from "@/lib/tenant/applySessionPortalSubdomain";
import { toScopedRoles } from "@/lib/auth/toScopedRoles";
import { dropMisplacedPersonas } from "@/lib/auth/personaValidity";
import type { RoleAssignment } from "@/lib/types/roles";

export type PersonaOption = {
  /** Stable key sent to POST /api/auth/switch-persona */
  key: string;
  label: string;
  role: string;
  scopeType: ScopedRole["scopeType"];
  scopeId?: string;
  /** The organisation this persona belongs to ("club:ID", "association:ID", "personal", "platform"). */
  orgKey?: string;
  /** The organisation's own name, without the role. */
  orgLabel?: string;
};

/** The personal context: own profile, playing stats and invitations, with no organisation. */
export const PERSONAL_PERSONA_KEY = "member::global::";

export function encodePersonaKey(
  role: string,
  scopeType: ScopedRole["scopeType"],
  scopeId?: string | null,
): string {
  return `${role}::${scopeType}::${scopeId ?? ""}`;
}

export function parsePersonaKey(
  key: string,
): { role: string; scopeType: ScopedRole["scopeType"]; scopeId?: string } | null {
  const parts = key.split("::");
  if (parts.length !== 3) return null;
  const [role, scopeType, scopeId] = parts;
  const st = scopeType as ScopedRole["scopeType"];
  if (!["global", "association", "club", "team"].includes(st)) return null;
  return {
    role,
    scopeType: st,
    scopeId: scopeId || undefined,
  };
}

/**
 * The level the session's own role is held at. A login can carry both a club and an association; an association-only
 * role (an association administrator) belongs to the association, a club-only role to the club.
 */
export function primaryScopeOfSession(session: SessionData): { scopeType: ScopedRole["scopeType"]; scopeId: string } {
  const types = (ROLE_DEFINITIONS[session.role as UserRole]?.scopeTypes ?? []) as string[];
  if (session.associationId && types.includes("association") && !types.includes("club")) {
    return { scopeType: "association", scopeId: String(session.associationId) };
  }
  if (session.clubId) return { scopeType: "club", scopeId: String(session.clubId) };
  if (session.associationId) return { scopeType: "association", scopeId: String(session.associationId) };
  return { scopeType: "global", scopeId: "" };
}

/** Current session’s active persona key (matches JWT primary scope). */
export function activePersonaKeyFromSession(session: SessionData): string {
  if (session.role === "super-admin") {
    return encodePersonaKey("super-admin", "global", "");
  }
  const { scopeType, scopeId } = primaryScopeOfSession(session);
  return encodePersonaKey(session.role, scopeType, scopeId);
}

export function personaIsAllowed(
  session: SessionData,
  parsed: { role: string; scopeType: ScopedRole["scopeType"]; scopeId?: string },
): boolean {
  if (session.role === "super-admin") return true;
  const target = encodePersonaKey(parsed.role, parsed.scopeType, parsed.scopeId);
  if (target === activePersonaKeyFromSession(session)) return true;
  const scoped = session.scopedRoles ?? [];
  return scoped.some(
    (r) => encodePersonaKey(r.role, r.scopeType, r.scopeId) === target,
  );
}

function humanRole(role: string): string {
  return String(role ?? "")
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Labels for sidebar switcher — optional club/assoc names from DB.
 */
export async function enrichPersonaLabels(
  db: Db,
  options: PersonaOption[],
): Promise<PersonaOption[]> {
  const clubIds = new Set<string>();
  const assocIds = new Set<string>();
  for (const o of options) {
    if (o.scopeType === "club" && o.scopeId) clubIds.add(o.scopeId);
    if (o.scopeType === "association" && o.scopeId) assocIds.add(o.scopeId);
    if (o.scopeType === "team" && o.scopeId) {
      const t = await db
        .collection("teams")
        .findOne({ teamId: o.scopeId }, { projection: { clubId: 1 } });
      if (t?.clubId) clubIds.add(String(t.clubId));
    }
  }

  const teamClub = new Map<string, string>();
  const teamName = new Map<string, string>();
  for (const o of options) {
    if (o.scopeType === "team" && o.scopeId) {
      const t = await db.collection("teams").findOne({ teamId: o.scopeId }, { projection: { clubId: 1, name: 1, displayName: 1 } });
      if (t?.clubId) teamClub.set(o.scopeId, String(t.clubId));
      const nm = String(t?.displayName ?? t?.name ?? "").trim();
      if (nm) teamName.set(o.scopeId, nm);
    }
  }

  const clubMap = new Map<string, string>();
  if (clubIds.size > 0) {
    const clubs = await db
      .collection("clubs")
      .find({ id: { $in: [...clubIds] } })
      .project({ id: 1, name: 1 })
      .toArray();
    for (const c of clubs) {
      if (c.id) clubMap.set(String(c.id), String(c.name ?? c.id));
    }
  }

  const assocMap = new Map<string, string>();
  if (assocIds.size > 0) {
    const assocs = await db
      .collection("associations")
      .find({ associationId: { $in: [...assocIds] } })
      .project({ associationId: 1, name: 1 })
      .toArray();
    for (const a of assocs) {
      if (a.associationId)
        assocMap.set(String(a.associationId), String(a.name ?? a.associationId));
    }
  }

  return options.map((o) => {
    let extra = "";
    if (o.scopeType === "club" && o.scopeId) {
      extra = clubMap.get(o.scopeId) ? ` — ${clubMap.get(o.scopeId)}` : "";
    } else if (o.scopeType === "association" && o.scopeId) {
      extra = assocMap.get(o.scopeId) ? ` — ${assocMap.get(o.scopeId)}` : "";
    } else if (o.scopeType === "team" && o.scopeId) {
      extra = ` — ${teamName.get(o.scopeId) ?? "Team"}`;
    }
    let orgKey = "personal";
    let orgLabel = "Personal";
    if (o.role === "super-admin" && o.scopeType === "global") {
      orgKey = "platform"; orgLabel = "Platform";
    } else if (o.scopeType === "club" && o.scopeId) {
      orgKey = `club:${o.scopeId}`; orgLabel = clubMap.get(o.scopeId) ?? o.scopeId;
    } else if (o.scopeType === "association" && o.scopeId) {
      orgKey = `association:${o.scopeId}`; orgLabel = assocMap.get(o.scopeId) ?? o.scopeId;
    } else if (o.scopeType === "team" && o.scopeId) {
      const cid = teamClub.get(o.scopeId);
      if (cid) { orgKey = `club:${cid}`; orgLabel = clubMap.get(cid) ?? cid; }
    }
    return {
      ...o,
      label: `${humanRole(o.role)}${extra}`,
      orgKey,
      orgLabel,
    };
  });
}

export async function buildPersonaOptions(
  db: Db,
  session: SessionData,
): Promise<PersonaOption[]> {
  const seen = new Set<string>();
  const raw: PersonaOption[] = [];

  const add = (
    role: string,
    scopeType: ScopedRole["scopeType"],
    scopeId?: string,
  ) => {
    if (!role) return;
    const key = encodePersonaKey(role, scopeType, scopeId);
    if (seen.has(key)) return;
    seen.add(key);
    raw.push({
      key,
      label: humanRole(role),
      role,
      scopeType,
      scopeId,
    });
  };

  if (session.role === "super-admin") {
    add("super-admin", "global", "");
  } else {
    const p = primaryScopeOfSession(session);
    add(session.role, p.scopeType, p.scopeId);
  }

  // Load additional personas from DB to keep the JWT small (avoid cookie size limits).
  let dbScoped: ScopedRole[] = [];
  try {
    if (session.memberId) {
      const mid = new ObjectId(String(session.memberId));
      const m = await db
        .collection("members")
        .findOne({ _id: mid }, { projection: { roles: 1, roleHoldings: 1, blueCard: 1, clubId: 1, "membership.clubId": 1 } });
      dbScoped = toScopedRoles([
        ...normalizeMemberRoles((m as any)?.roles, (m as any)?.membership?.clubId || (m as any)?.clubId || session.clubId),
        ...(legacyAssignmentsFor(Array.isArray((m as any)?.roleHoldings) ? (m as any).roleHoldings : [], {
          blueCardValid: blueCardStatus((m as any)?.blueCard).ok,
        }) as RoleAssignment[]),
      ]);
    }
    // A staff login also carries the roles on its own account (linked or not).
    if (session.userId && (!session.memberId || session.staffUser)) {
      const uid = String(session.userId);
      const u = await db.collection("users").findOne(
        {
          $or: [
            { userId: uid },
            ...(ObjectId.isValid(uid) ? [{ _id: new ObjectId(uid) }] : []),
          ],
        },
        { projection: { roles: 1 } },
      );
      const roles = Array.isArray((u as any)?.roles)
        ? ((u as any).roles as RoleAssignment[])
        : [];
      dbScoped = [...dbScoped, ...toScopedRoles(roles)];
    }
  } catch {
    dbScoped = [];
  }

  for (const sr of [...(session.scopedRoles ?? []), ...dbScoped]) {
    add(sr.role, sr.scopeType, sr.scopeId);
  }

  // Personal context (own profile, stats, invitations): offered to members who also work in an organisation
  // in an operational role. Plain members and players already land there.
  const PERSONAL_ONLY = new Set(["member", "player", "parent", "volunteer"]);
  if (session.memberId && raw.some((o) => o.role !== "super-admin" && !PERSONAL_ONLY.has(o.role) && o.scopeType !== "global")) {
    add("member", "global", "");
  }

  return enrichPersonaLabels(db, dropMisplacedPersonas(raw));
}

export async function sessionWithPersona(
  db: Db,
  session: SessionData,
  personaKey: string,
): Promise<SessionData | null> {
  const parsed = parsePersonaKey(personaKey);
  if (!parsed) return null;

  const base: SessionData = {
    ...session,
    scopedRoles: session.scopedRoles,
  };

  if (parsed.role === "super-admin" && parsed.scopeType === "global") {
    return applyPortalSubdomainToSession(db, {
      ...base,
      role: "super-admin",
      associationId: null,
      associationLevel: undefined,
      clubId: null,
      clubSlug: null,
      clubName: undefined,
    });
  }

  if (parsed.scopeType === "association" && parsed.scopeId) {
    const assoc = await db.collection("associations").findOne(
      { associationId: parsed.scopeId },
      { projection: { level: 1 } },
    );
    let associationLevel: AssociationLevel | undefined;
    if (assoc && typeof assoc.level === "number") {
      associationLevel = numericLevelToString(assoc.level);
    }
    return applyPortalSubdomainToSession(db, {
      ...base,
      role: parsed.role,
      associationId: parsed.scopeId,
      associationLevel,
      clubId: null,
      clubSlug: null,
      clubName: undefined,
    });
  }

  if (parsed.scopeType === "club" && parsed.scopeId) {
    const club = await db.collection("clubs").findOne({
      $or: [{ id: parsed.scopeId }, { clubId: parsed.scopeId }],
    });
    if (!club) return null;
    const id = String(club.id ?? club.clubId ?? parsed.scopeId);
    let clubSlug = club.slug ? String(club.slug) : undefined;
    if (!clubSlug && club.name) {
      clubSlug = generateSlug(String(club.name));
      await db
        .collection("clubs")
        .updateOne({ _id: club._id }, { $set: { slug: clubSlug } });
    }
    const parentAssociationId = club.parentAssociationId
      ? String(club.parentAssociationId)
      : null;
    let associationLevel: AssociationLevel | undefined;
    if (parentAssociationId) {
      const assoc = await db.collection("associations").findOne(
        { associationId: parentAssociationId },
        { projection: { level: 1 } },
      );
      if (assoc && typeof assoc.level === "number") {
        associationLevel = numericLevelToString(assoc.level);
      }
    }
    return applyPortalSubdomainToSession(db, {
      ...base,
      role: parsed.role,
      associationId: parentAssociationId,
      associationLevel,
      clubId: id,
      clubSlug: clubSlug ?? null,
      clubName: club.name ? String(club.name) : undefined,
    });
  }

  if (parsed.scopeType === "team" && parsed.scopeId) {
    const team = await db
      .collection("teams")
      .findOne({ teamId: parsed.scopeId }, { projection: { clubId: 1 } });
    if (!team?.clubId) return null;
    const clubId = String(team.clubId);
    const club = await db.collection("clubs").findOne({
      $or: [{ id: clubId }, { clubId: clubId }],
    });
    if (!club) return null;
    const id = String(club.id ?? club.clubId ?? clubId);
    let clubSlug = club.slug ? String(club.slug) : undefined;
    if (!clubSlug && club.name) {
      clubSlug = generateSlug(String(club.name));
      await db
        .collection("clubs")
        .updateOne({ _id: club._id }, { $set: { slug: clubSlug } });
    }
    const parentAssociationId = club.parentAssociationId
      ? String(club.parentAssociationId)
      : null;
    let associationLevel: AssociationLevel | undefined;
    if (parentAssociationId) {
      const assoc = await db.collection("associations").findOne(
        { associationId: parentAssociationId },
        { projection: { level: 1 } },
      );
      if (assoc && typeof assoc.level === "number") {
        associationLevel = numericLevelToString(assoc.level);
      }
    }
    return applyPortalSubdomainToSession(db, {
      ...base,
      role: parsed.role,
      associationId: parentAssociationId,
      associationLevel,
      clubId: id,
      clubSlug: clubSlug ?? null,
      clubName: club.name ? String(club.name) : undefined,
    });
  }

  if (parsed.scopeType === "global") {
    // Acting as yourself (Member, personal): stay in your home club, so its colours, portal host and club-scoped
    // pages (incidents, training...) keep working. Only people with no home club get a club-less session.
    if (session.memberId && parsed.role !== "super-admin") {
      try {
        const m = await db.collection("members").findOne(
          { _id: new ObjectId(String(session.memberId)) },
          { projection: { clubId: 1, "membership.clubId": 1 } },
        );
        const home = String((m as any)?.membership?.clubId || (m as any)?.clubId || "");
        if (home) {
          const inClub = await sessionWithPersona(db, session, encodePersonaKey(parsed.role, "club", home));
          if (inClub) return inClub;
        }
      } catch {
        /* fall through to a club-less session */
      }
    }
    return applyPortalSubdomainToSession(db, {
      ...base,
      role: parsed.role,
      associationId: null,
      associationLevel: undefined,
      clubId: null,
      clubSlug: null,
      clubName: undefined,
    });
  }

  return null;
}
