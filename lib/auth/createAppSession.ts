/**
 * Shared session creation for password login and OIDC SSO (no password check).
 */

import { legacyAssignmentsFor, type RoleHolding } from "@/lib/access/matrix";
import { blueCardStatus } from "@/lib/members/blueCard";
import { normalizeMemberRoles } from "@/lib/auth/memberRoles";
import { memberStatusString } from "@/lib/members/statusValue";
import { canSignIn, normaliseAccountState } from "@/lib/auth/accountRules";
import type { Db, Document } from "mongodb";
import type { SessionData } from "@/lib/auth/session";
import { generateSlug } from "@/lib/utils/slug";
import { getPrimaryRole, numericLevelToString } from "@/lib/types/roles";
import type { RoleAssignment, AssociationLevel } from "@/lib/types/roles";
import {
  buildTenantOrigin,
  extractPortalSlugFromTenantOrigin,
} from "@/lib/tenant/subdomainUrls";
import {
  associationPortalSubdomain,
  clubPortalSubdomain,
} from "@/lib/tenant/portalLabels";
import { toScopedRoles } from "@/lib/auth/toScopedRoles";
import { resolvePortalSubdomainLabel } from "@/lib/auth/postLoginTenant";

function activeScopedRolesForSession(opts: {
  role: string;
  associationId: string | null;
  clubId: string | null;
}): SessionData["scopedRoles"] {
  // Keep the cookie small: store only the active scope. Full persona options are loaded from DB.
  if (opts.clubId) {
    return [{ role: opts.role, scopeType: "club", scopeId: opts.clubId }];
  }
  if (opts.associationId) {
    return [
      { role: opts.role, scopeType: "association", scopeId: opts.associationId },
    ];
  }
  return undefined;
}

export type StaffSessionOk = {
  ok: true;
  accountType: "user";
  /** Set on the HTTP response with `attachSessionCookie` (Route Handlers). */
  sessionData: SessionData;
  forcePasswordChange: boolean;
  clubPortalOrigin?: string;
  associationPortalOrigin?: string;
  user: {
    userId: string;
    username: string;
    email: string;
    firstName: string;
    lastName: string;
    role: string;
    associationId: string | null;
    clubId: string | null;
    clubSlug: string | null;
    clubName: string | null;
    forcePasswordChange: boolean;
  };
};

export type MemberSessionOk = {
  ok: true;
  accountType: "member";
  sessionData: SessionData;
  forcePasswordChange: boolean;
  clubPortalOrigin?: string;
  associationPortalOrigin?: string;
  user: {
    memberId: string;
    username: string;
    email: string;
    firstName: string;
    lastName: string;
    role: string;
    associationId: string | null;
    clubId: string | null;
    clubSlug: string | null;
    clubName: string | null;
    forcePasswordChange: boolean;
  };
};

export type SessionEstablishResult =
  | StaffSessionOk
  | MemberSessionOk
  | { ok: false; status: number; error: string };

export async function createStaffUserSession(
  db: Db,
  user: Document,
): Promise<SessionEstablishResult> {
  // Active and restricted (read-only) logins may sign in; disabled and deleted ones may not.
  if (!canSignIn(normaliseAccountState(user.status))) {
    return {
      ok: false,
      status: 403,
      error: "Account is not active. Please contact an administrator.",
    };
  }

  const firstName = (user.firstName || "").trim();
  const lastName = (user.lastName || "").trim();
  const fullName = `${firstName} ${lastName}`.trim() || String(user.username || "");

  const dbRoles: RoleAssignment[] = Array.isArray(user.roles)
    ? (user.roles as RoleAssignment[])
    : [];
  const role: string =
    dbRoles.length > 0 ? getPrimaryRole(dbRoles) : (user.role || "member");
  // IMPORTANT: do not store full scoped roles in the JWT; it can exceed cookie size limits.
  // Persona options are derived from DB on demand.
  const _scopedRoles = toScopedRoles(dbRoles);

  let clubName: string | undefined;
  let clubSlug: string | undefined;
  let clubDoc: Record<string, unknown> | null = null;
  if (user.clubId) {
    clubDoc = (await db.collection("clubs").findOne({
      $or: [{ id: user.clubId }, { clubId: user.clubId }],
    })) as Record<string, unknown> | null;
    if (clubDoc) {
      clubName = clubDoc.name as string | undefined;
      if (clubDoc.slug) {
        clubSlug = String(clubDoc.slug);
      } else if (clubDoc.name) {
        clubSlug = generateSlug(String(clubDoc.name));
        await db.collection("clubs").updateOne(
          { $or: [{ id: user.clubId }, { clubId: user.clubId }] },
          { $set: { slug: clubSlug } },
        );
      }
    }
  }

  const forcePasswordChange = user.forcePasswordChange === true;

  let associationLevel: AssociationLevel | undefined;
  let associationPortalOrigin: string | undefined;
  type AssocProjection = {
    level?: number;
    code?: string;
    portalSlug?: string;
  } | null;
  let assocDoc: AssocProjection = null;
  if (user.associationId) {
    assocDoc = (await db.collection("associations").findOne(
      { associationId: user.associationId },
      { projection: { level: 1, code: 1, portalSlug: 1 } },
    )) as AssocProjection;
    if (assocDoc && typeof assocDoc.level === "number") {
      associationLevel = numericLevelToString(assocDoc.level);
    }
    if (assocDoc) {
      associationPortalOrigin = buildTenantOrigin(
        associationPortalSubdomain({
          code: assocDoc.code,
          portalSlug: assocDoc.portalSlug,
        }),
      );
    }
  }

  const clubPortalOrigin = clubDoc
    ? buildTenantOrigin(
        clubPortalSubdomain({
          shortName: clubDoc.shortName as string | undefined,
          abbreviation: clubDoc.abbreviation as string | undefined,
          portalSlug: clubDoc.portalSlug as string | undefined,
          slug: clubDoc.slug as string | undefined,
        }),
      )
    : undefined;

  let portalSubdomain = resolvePortalSubdomainLabel({
    role,
    clubId: user.clubId ? String(user.clubId) : null,
    club: clubDoc
      ? {
          shortName: clubDoc.shortName as string | undefined,
          abbreviation: clubDoc.abbreviation as string | undefined,
          portalSlug: clubDoc.portalSlug as string | undefined,
          slug: clubDoc.slug as string | undefined,
        }
      : null,
    associationId: user.associationId ? String(user.associationId) : null,
    association: assocDoc
      ? { code: assocDoc.code, portalSlug: assocDoc.portalSlug }
      : null,
  });
  if (!portalSubdomain && associationPortalOrigin) {
    portalSubdomain = extractPortalSlugFromTenantOrigin(associationPortalOrigin);
  }
  if (!portalSubdomain && clubPortalOrigin) {
    portalSubdomain = extractPortalSlugFromTenantOrigin(clubPortalOrigin);
  }

  const sessionData: SessionData = {
    userId: user.userId || user._id.toString(),
    // Set when this login has been linked to the person's member record (scripts/link-users-to-members.ts).
    ...(user.memberId ? { memberId: String(user.memberId) } : {}),
    staffUser: true,
    sessionVersion: Number(user.sessionVersion) || 0,
    email: user.email || `${user.username}@local`,
    name: fullName,
    firstName,
    lastName,
    role,
    scopedRoles: activeScopedRolesForSession({
      role,
      associationId: user.associationId || null,
      clubId: user.clubId || null,
    }),
    associationId: user.associationId || null,
    associationLevel,
    clubId: user.clubId || null,
    clubSlug: clubSlug || null,
    clubName,
    username: user.username,
    forcePasswordChange,
    portalSubdomain,
  };

  await db.collection("users").updateOne(
    { _id: user._id },
    { $set: { lastLogin: new Date(), loginAttempts: 0 } },
  );

  return {
    ok: true,
    accountType: "user",
    sessionData,
    forcePasswordChange,
    clubPortalOrigin,
    associationPortalOrigin,
    user: {
      userId: user.userId || user._id.toString(),
      username: user.username,
      email: user.email,
      firstName,
      lastName,
      role,
      associationId: user.associationId || null,
      clubId: user.clubId || null,
      clubSlug: clubSlug || null,
      clubName: clubName || null,
      forcePasswordChange,
    },
  };
}

export async function createMemberSession(
  db: Db,
  member: Document,
): Promise<SessionEstablishResult> {
  if (!canSignIn(normaliseAccountState(member.auth?.status))) {
    return {
      ok: false,
      status: 403,
      error: "Account is not active. Please contact your club administrator.",
    };
  }
  const memberStatus = memberStatusString(member);
  if (memberStatus && memberStatus !== "active") {
    return {
      ok: false,
      status: 403,
      error:
        "Account is not active. Please contact your club administrator.",
    };
  }

  const firstName = (
    member.personalInfo?.firstName ||
    member.firstName ||
    ""
  ).trim();
  const lastName = (
    member.personalInfo?.lastName ||
    member.lastName ||
    ""
  ).trim();
  const fullName =
    `${firstName} ${lastName}`.trim() || member.auth?.username || "";
  const memberEmail =
    member.contact?.email ||
    member.email ||
    `${member.auth?.username}@local`;
  const memberClubId =
    member.clubId || member.membership?.clubId || null;
  const memberAssocId = member.associationId || null;
  const forcePasswordChange = member.auth?.forcePasswordChange === true;

  // Imported members keep roles as plain strings ("role-player"); convert them to assignments.
  // Roles held through the Roles & Access Matrix (accepted appointments) add their nearest coarse role.
  const matrixHoldings = Array.isArray(member.roleHoldings) ? (member.roleHoldings as RoleHolding[]) : [];
  const memberDbRoles: RoleAssignment[] = [
    ...normalizeMemberRoles(member.roles, memberClubId),
    ...(legacyAssignmentsFor(matrixHoldings, { blueCardValid: blueCardStatus(member.blueCard).ok }) as RoleAssignment[]),
  ];
  const primary = memberDbRoles.length > 0 ? getPrimaryRole(memberDbRoles) : "";
  const role: string =
    primary && primary !== "public" ? primary : member.auth?.role || "member";
  const _memberScopedRoles = toScopedRoles(memberDbRoles);
  // A member signs in to their Member profile, in their own club or association. Any other roles they hold
  // (umpire, coach, administrator...) are one tap away in the profile menu. Platform admins are left as they are.
  const sessionRole = role === "super-admin" ? role : "member";

  let clubName: string | undefined;
  let memberClubSlug: string | undefined;
  let memberClubDoc: Record<string, unknown> | null = null;
  if (memberClubId) {
    memberClubDoc = (await db.collection("clubs").findOne({
      $or: [{ id: memberClubId }, { clubId: memberClubId }],
    })) as Record<string, unknown> | null;
    if (memberClubDoc) {
      clubName = memberClubDoc.name as string | undefined;
      if (memberClubDoc.slug) {
        memberClubSlug = String(memberClubDoc.slug);
      } else if (memberClubDoc.name) {
        memberClubSlug = generateSlug(String(memberClubDoc.name));
        await db.collection("clubs").updateOne(
          { $or: [{ id: memberClubId }, { clubId: memberClubId }] },
          { $set: { slug: memberClubSlug } },
        );
      }
    }
  }

  let memberAssocLevel: AssociationLevel | undefined;
  let memberAssociationPortalOrigin: string | undefined;
  type MemberAssocProjection = {
    level?: number;
    code?: string;
    portalSlug?: string;
  } | null;
  let memberAssocDoc: MemberAssocProjection = null;
  if (memberAssocId) {
    memberAssocDoc = (await db.collection("associations").findOne(
      { associationId: memberAssocId },
      { projection: { level: 1, code: 1, portalSlug: 1 } },
    )) as MemberAssocProjection;
    if (memberAssocDoc && typeof memberAssocDoc.level === "number") {
      memberAssocLevel = numericLevelToString(memberAssocDoc.level);
    }
    if (memberAssocDoc) {
      memberAssociationPortalOrigin = buildTenantOrigin(
        associationPortalSubdomain({
          code: memberAssocDoc.code,
          portalSlug: memberAssocDoc.portalSlug,
        }),
      );
    }
  }

  const memberClubPortalOrigin = memberClubDoc
    ? buildTenantOrigin(
        clubPortalSubdomain({
          shortName: memberClubDoc.shortName as string | undefined,
          abbreviation: memberClubDoc.abbreviation as string | undefined,
          portalSlug: memberClubDoc.portalSlug as string | undefined,
          slug: memberClubDoc.slug as string | undefined,
        }),
      )
    : undefined;

  let memberPortalSubdomain = resolvePortalSubdomainLabel({
    role,
    clubId: memberClubId ? String(memberClubId) : null,
    club: memberClubDoc
      ? {
          shortName: memberClubDoc.shortName as string | undefined,
          abbreviation: memberClubDoc.abbreviation as string | undefined,
          portalSlug: memberClubDoc.portalSlug as string | undefined,
          slug: memberClubDoc.slug as string | undefined,
        }
      : null,
    associationId: memberAssocId ? String(memberAssocId) : null,
    association: memberAssocDoc
      ? { code: memberAssocDoc.code, portalSlug: memberAssocDoc.portalSlug }
      : null,
  });
  if (!memberPortalSubdomain && memberAssociationPortalOrigin) {
    memberPortalSubdomain = extractPortalSlugFromTenantOrigin(
      memberAssociationPortalOrigin,
    );
  }
  if (!memberPortalSubdomain && memberClubPortalOrigin) {
    memberPortalSubdomain = extractPortalSlugFromTenantOrigin(
      memberClubPortalOrigin,
    );
  }

  const sessionData: SessionData = {
    userId: member._id.toString(),
    sessionVersion: Number(member.auth?.sessionVersion) || 0,
    email: memberEmail,
    name: fullName,
    firstName,
    lastName,
    role: sessionRole,
    scopedRoles: activeScopedRolesForSession({
      role: sessionRole,
      associationId: memberAssocId,
      clubId: memberClubId,
    }),
    associationId: memberAssocId,
    associationLevel: memberAssocLevel,
    clubId: memberClubId,
    clubSlug: memberClubSlug || null,
    clubName,
    memberId: member._id.toString(),
    username: member.auth?.username,
    forcePasswordChange,
    portalSubdomain: memberPortalSubdomain,
    roleVersion: typeof member.roleVersion === "number" ? member.roleVersion : 0,
  };

  await db.collection("members").updateOne(
    { _id: member._id },
    { $set: { "auth.lastLogin": new Date().toISOString() } },
  );

  return {
    ok: true,
    accountType: "member",
    sessionData,
    forcePasswordChange,
    clubPortalOrigin: memberClubPortalOrigin,
    associationPortalOrigin: memberAssociationPortalOrigin,
    user: {
      memberId: member._id.toString(),
      username: member.auth?.username,
      email: memberEmail,
      firstName,
      lastName,
      role: sessionRole,
      associationId: memberAssocId,
      clubId: memberClubId,
      clubSlug: memberClubSlug || null,
      clubName: clubName || null,
      forcePasswordChange,
    },
  };
}
